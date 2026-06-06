import { eq, and, gte, lte, isNull, sql, desc } from "drizzle-orm";
import { getDb, createAuditLog, createAttendanceRecord, updateAttendanceRecord, getAttendanceByEmployeeAndDate } from "./db";
import { accessLogs, attendanceRecords, employees, leaveApplications, users } from "../drizzle/schema";

export async function runAccessLogsSync() {
  const db = await getDb();
  if (!db) {
    console.warn("[Sync] Database not available, skipping sync");
    return { processedLogs: 0, duplicates: 0, updatedRecords: 0 };
  }

  try {
    // 1. Pull all unprocessed logs ordered by accessTime ascending
    const unprocessedLogs = await db
      .select()
      .from(accessLogs)
      .where(isNull(accessLogs.processedAt))
      .orderBy(accessLogs.accessTime);

    if (unprocessedLogs.length === 0) {
      return { processedLogs: 0, duplicates: 0, updatedRecords: 0 };
    }

    let processedCount = 0;
    let duplicateCount = 0;
    let updatedRecordsCount = 0;

    // We need to group logs by employee and date to process them.
    // For duplicate detection, we compare each log to the previous non-duplicate swipe in the same direction for that employee.
    const getPrevNonDuplicateLog = async (employeeId: number, direction: "entry" | "exit", beforeTime: Date) => {
      const result = await db
        .select()
        .from(accessLogs)
        .where(
          and(
            eq(accessLogs.employeeId, employeeId),
            eq(accessLogs.accessType, direction),
            eq(accessLogs.isDuplicate, false),
            lte(accessLogs.accessTime, beforeTime)
          )
        )
        .orderBy(desc(accessLogs.accessTime))
        .limit(1);
      return result.length > 0 ? result[0] : null;
    };

    const batchLastLogs = new Map<string, Date>(); // key: `${employeeId}-${direction}`, value: accessTime
    const processedLogsToUpdate: { id: number; isDuplicate: boolean; processedAt: Date }[] = [];

    for (const log of unprocessedLogs) {
      if (!log.employeeId) {
        processedLogsToUpdate.push({ id: log.id, isDuplicate: false, processedAt: new Date() });
        processedCount++;
        continue;
      }

      const key = `${log.employeeId}-${log.accessType}`;
      let lastTime = batchLastLogs.get(key);

      if (!lastTime) {
        const prevLog = await getPrevNonDuplicateLog(log.employeeId, log.accessType, log.accessTime);
        if (prevLog) {
          lastTime = prevLog.accessTime;
        }
      }

      let isDuplicate = false;
      if (lastTime) {
        const diffMs = Math.abs(log.accessTime.getTime() - lastTime.getTime());
        if (diffMs <= 2 * 60 * 1000) { // 2 minutes window
          isDuplicate = true;
        }
      }

      if (!isDuplicate) {
        batchLastLogs.set(key, log.accessTime);
      } else {
        duplicateCount++;
      }

      processedLogsToUpdate.push({
        id: log.id,
        isDuplicate,
        processedAt: new Date(),
      });
      processedCount++;
    }

    // Update access logs in DB
    for (const logUpdate of processedLogsToUpdate) {
      await db
        .update(accessLogs)
        .set({
          isDuplicate: logUpdate.isDuplicate,
          processedAt: logUpdate.processedAt,
        })
        .where(eq(accessLogs.id, logUpdate.id));
    }

    // Compile daily attendance records based on first entry and last exit swipes.
    const employeeDates = new Set<string>();
    for (const log of unprocessedLogs) {
      const isDup = processedLogsToUpdate.find(u => u.id === log.id)?.isDuplicate;
      if (isDup) continue;
      if (!log.employeeId) continue;
      
      const dateStr = log.accessTime.toISOString().split("T")[0];
      employeeDates.add(`${log.employeeId}:${dateStr}`);
    }

    for (const empDate of employeeDates) {
      const [empIdStr, dateStr] = empDate.split(":");
      const employeeId = parseInt(empIdStr);
      const date = new Date(dateStr);

      const startOfDay = new Date(date);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(date);
      endOfDay.setHours(23, 59, 59, 999);

      const logsForDay = await db
        .select()
        .from(accessLogs)
        .where(
          and(
            eq(accessLogs.employeeId, employeeId),
            eq(accessLogs.isDuplicate, false),
            gte(accessLogs.accessTime, startOfDay),
            lte(accessLogs.accessTime, endOfDay)
          )
        )
        .orderBy(accessLogs.accessTime);

      const entries = logsForDay.filter(l => l.accessType === "entry");
      const exits = logsForDay.filter(l => l.accessType === "exit");

      if (entries.length === 0) {
        continue;
      }

      const checkInTime = entries[0].accessTime;
      const checkOutTime = exits.length > 0 ? exits[exits.length - 1].accessTime : null;

      let workingHours = 0;
      let isOvertime = false;
      let status: "present" | "half_day" | "weekend" | "leave" | "holiday" | "absent" = "present";

      if (checkOutTime) {
        workingHours = (checkOutTime.getTime() - checkInTime.getTime()) / (1000 * 60 * 60);
        workingHours = parseFloat(workingHours.toFixed(2));
        isOvertime = workingHours > 9;
        if (workingHours < 4) {
          status = "half_day";
        }
      }

      const dayOfWeek = date.getDay();
      const isWeekend = (dayOfWeek === 0 || dayOfWeek === 6);
      if (isWeekend) {
        status = "weekend";
      }

      const existing = await getAttendanceByEmployeeAndDate(employeeId, date);

      // Check if there is an approved leave application
      const leaveApp = await db
        .select()
        .from(leaveApplications)
        .where(
          and(
            eq(leaveApplications.employeeId, employeeId),
            eq(leaveApplications.status, "approved"),
            lte(leaveApplications.startDate, endOfDay),
            gte(leaveApplications.endDate, startOfDay)
          )
        )
        .limit(1);

      if (leaveApp.length > 0 && !checkOutTime && workingHours === 0) {
        status = "leave";
      }

      if (existing) {
        await db
          .update(attendanceRecords)
          .set({
            checkInTime: checkInTime || existing.checkInTime,
            checkOutTime: checkOutTime || existing.checkOutTime,
            workingHours: checkOutTime ? workingHours.toString() : existing.workingHours,
            isOvertime: checkOutTime ? isOvertime : existing.isOvertime,
            status: existing.status === "leave" && status === "present" ? "present" : status,
          })
          .where(eq(attendanceRecords.id, existing.id));
      } else {
        await db.insert(attendanceRecords).values({
          employeeId,
          date,
          checkInTime,
          checkOutTime,
          workingHours: checkOutTime ? workingHours.toString() : null,
          isOvertime,
          status,
        });
      }

      updatedRecordsCount++;
    }

    // Create audit log
    await createAuditLog({
      userId: null,
      action: "ACCESS_LOGS_SYNC",
      entityType: "system",
      changes: JSON.stringify({
        processedLogs: processedCount,
        duplicates: duplicateCount,
        updatedRecords: updatedRecordsCount,
      }),
    });

    return {
      processedLogs: processedCount,
      duplicates: duplicateCount,
      updatedRecords: updatedRecordsCount,
    };
  } catch (error) {
    console.error("[Sync] Sync failed with error:", error);
    throw error;
  }
}
