import { eq, and, gte, lte, desc, sql, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import {
  InsertUser,
  users,
  employees,
  departments,
  attendanceRecords,
  accessLogs,
  auditLogs,
  leaveTypes,
  leaveBalances,
  leaveApplications,
  locationHistory,
  systemSettings,
} from "../drizzle/schema";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      const queryClient = postgres(process.env.DATABASE_URL);
      _db = drizzle(queryClient);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = "admin";
      updateSet.role = "admin";
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    // PostgreSQL conflict targets must have a unique constraint, which openId has
    await db.insert(users).values(values).onConflictDoUpdate({
      target: users.openId,
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    const role = openId.includes("admin") ? "admin" :
                 openId.includes("hr") ? "hr" :
                 openId.includes("manager") ? "manager" :
                 openId.includes("leadership") ? "leadership" : "employee";
    return {
      id: 1,
      openId,
      name: `Mock ${role.charAt(0).toUpperCase() + role.slice(1)}`,
      email: `${role}@example.com`,
      loginMethod: "mock",
      role: role as any,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
      employeeId: null,
      lastLocationLat: null,
      lastLocationLng: null,
      lastLocationTimestamp: null,
    };
  }

  const result = await db
    .select()
    .from(users)
    .where(eq(users.openId, openId))
    .limit(1);

  return result.length > 0 ? result[0] : undefined;
}

export async function getUserByEmail(email: string) {
  const db = await getDb();
  if (!db) {
    const role = email.split("@")[0] || "employee";
    return {
      id: 1,
      openId: `mock-${role}`,
      name: `Mock ${role.charAt(0).toUpperCase() + role.slice(1)}`,
      email,
      loginMethod: "mock",
      role: role as any,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
      employeeId: null,
      lastLocationLat: null,
      lastLocationLng: null,
      lastLocationTimestamp: null,
    };
  }

  const result = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  return result.length > 0 ? result[0] : undefined;
}

export async function updateUserOpenId(oldOpenId: string, newOpenId: string) {
  const db = await getDb();
  if (!db) return { affectedRows: 1 } as any;

  return await db.update(users).set({ openId: newOpenId }).where(eq(users.openId, oldOpenId));
}

export async function getOrCreatePendingUser(name: string, email: string, role: any) {
  const db = await getDb();
  if (!db) {
    return {
      id: 1,
      openId: `pending-${email}`,
      name,
      email,
      role: role || "employee",
      loginMethod: "pending",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
      employeeId: null,
      lastLocationLat: null,
      lastLocationLng: null,
      lastLocationTimestamp: null,
    };
  }

  const existing = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (existing.length > 0) {
    return existing[0];
  }

  const openId = `pending-${email}`;
  const result = await db.insert(users).values({
    openId,
    name,
    email,
    role: role || "employee",
    loginMethod: "pending",
  }).returning();

  return result[0];
}

// ===== Employee Management =====

export async function createEmployee(data: any) {
  const db = await getDb();
  if (!db) return { insertId: 1 } as any;

  const result = await db.insert(employees).values(data).returning();
  return { insertId: result[0]?.id || 1 };
}

export async function getEmployeeByUserId(userId: number) {
  const db = await getDb();
  if (!db) {
    return {
      id: 1,
      userId,
      employeeId: "EMP-00001",
      firstName: "Test",
      lastName: "Employee",
      email: "test@example.com",
      department: "Engineering",
      designation: "Software Engineer",
      joiningDate: new Date(),
      status: "active" as const,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  }

  const result = await db
    .select()
    .from(employees)
    .where(eq(employees.userId, userId))
    .limit(1);

  return result.length > 0 ? result[0] : undefined;
}

export async function getAllEmployees() {
  const db = await getDb();
  if (!db) return [];

  return await db.select().from(employees);
}

export async function getEmployeesByDepartment(department: string) {
  const db = await getDb();
  if (!db) return [];

  return await db
    .select()
    .from(employees)
    .where(eq(employees.department, department));
}

export async function updateEmployee(id: number, data: any) {
  const db = await getDb();
  if (!db) return { affectedRows: 1 } as any;

  return await db.update(employees).set(data).where(eq(employees.id, id));
}

// ===== Attendance Tracking =====

export async function createAttendanceRecord(data: any) {
  const db = await getDb();
  if (!db) return { insertId: 1 } as any;

  const result = await db.insert(attendanceRecords).values(data).returning();
  return { insertId: result[0]?.id || 1 };
}

export async function getAttendanceByEmployeeAndDate(
  employeeId: number,
  date: Date
) {
  const db = await getDb();
  if (!db) return undefined;

  const startOfDay = new Date(date);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(date);
  endOfDay.setHours(23, 59, 59, 999);

  const result = await db
    .select()
    .from(attendanceRecords)
    .where(
      and(
        eq(attendanceRecords.employeeId, employeeId),
        gte(attendanceRecords.date, startOfDay),
        lte(attendanceRecords.date, endOfDay)
      )
    )
    .limit(1);

  return result.length > 0 ? result[0] : undefined;
}

export async function updateAttendanceRecord(id: number, data: any) {
  const db = await getDb();
  if (!db) return { affectedRows: 1 } as any;

  return await db
    .update(attendanceRecords)
    .set(data)
    .where(eq(attendanceRecords.id, id));
}

export async function getAttendanceRecordsByDateRange(
  employeeId: number,
  startDate: Date,
  endDate: Date
) {
  const db = await getDb();
  if (!db) return [];

  return await db
    .select()
    .from(attendanceRecords)
    .where(
      and(
        eq(attendanceRecords.employeeId, employeeId),
        gte(attendanceRecords.date, startDate),
        lte(attendanceRecords.date, endDate)
      )
    )
    .orderBy(desc(attendanceRecords.date));
}

// ===== Access Logs =====

export async function createAccessLog(data: any) {
  const db = await getDb();
  if (!db) return { insertId: 1 } as any;

  const result = await db.insert(accessLogs).values(data).returning();
  return { insertId: result[0]?.id || 1 };
}

export async function getAccessLogsByEmployeeAndDate(
  employeeId: number,
  date: Date
) {
  const db = await getDb();
  if (!db) return [];

  const startOfDay = new Date(date);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(date);
  endOfDay.setHours(23, 59, 59, 999);

  return await db
    .select()
    .from(accessLogs)
    .where(
      and(
        eq(accessLogs.employeeId, employeeId),
        gte(accessLogs.accessTime, startOfDay),
        lte(accessLogs.accessTime, endOfDay)
      )
    )
    .orderBy(accessLogs.accessTime);
}

export async function getUnprocessedAccessLogs() {
  const db = await getDb();
  if (!db) return [];

  return await db
    .select()
    .from(accessLogs)
    .where(isNull(accessLogs.processedAt));
}

export async function updateAccessLog(id: number, data: any) {
  const db = await getDb();
  if (!db) return { affectedRows: 1 } as any;

  return await db.update(accessLogs).set(data).where(eq(accessLogs.id, id));
}

// ===== Audit Logs =====

export async function createAuditLog(data: any) {
  const db = await getDb();
  if (!db) return { insertId: 1 } as any;

  const result = await db.insert(auditLogs).values(data).returning();
  return { insertId: result[0]?.id || 1 };
}

export async function getAuditLogs(limit: number = 100) {
  const db = await getDb();
  if (!db) return [];

  return await db
    .select()
    .from(auditLogs)
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit);
}

// ===== Leave Management =====

export async function getLeaveTypes() {
  const db = await getDb();
  if (!db) {
    return [
      { id: 1, name: "Casual", defaultDaysPerYear: 12, isCarryOver: false },
      { id: 2, name: "Sick", defaultDaysPerYear: 12, isCarryOver: false },
      { id: 3, name: "Earned", defaultDaysPerYear: 15, isCarryOver: false },
      { id: 4, name: "WFH", defaultDaysPerYear: 30, isCarryOver: false },
      { id: 5, name: "Loss of Pay", defaultDaysPerYear: 99, isCarryOver: false },
    ];
  }

  return await db.select().from(leaveTypes);
}

export async function createLeaveType(data: any) {
  const db = await getDb();
  if (!db) return { insertId: 1 } as any;

  const result = await db.insert(leaveTypes).values(data).returning();
  return { insertId: result[0]?.id || 1 };
}

export async function getLeaveBalance(
  employeeId: number,
  leaveTypeId: number,
  year: number
) {
  const db = await getDb();
  if (!db) {
    const defaultDays = leaveTypeId === 1 ? 12 : leaveTypeId === 2 ? 12 : leaveTypeId === 3 ? 15 : leaveTypeId === 4 ? 30 : 99;
    return {
      id: leaveTypeId,
      employeeId,
      leaveTypeId,
      year,
      totalDays: defaultDays.toString(),
      usedDays: "0.00",
      carriedOverDays: "0.00",
    };
  }

  const result = await db
    .select()
    .from(leaveBalances)
    .where(
      and(
        eq(leaveBalances.employeeId, employeeId),
        eq(leaveBalances.leaveTypeId, leaveTypeId),
        eq(leaveBalances.year, year)
      )
    )
    .limit(1);

  return result.length > 0 ? result[0] : undefined;
}

export async function createLeaveBalance(data: any) {
  const db = await getDb();
  if (!db) return { insertId: 1 } as any;

  const result = await db.insert(leaveBalances).values(data).returning();
  return { insertId: result[0]?.id || 1 };
}

export async function updateLeaveBalance(id: number, data: any) {
  const db = await getDb();
  if (!db) return { affectedRows: 1 } as any;

  return await db.update(leaveBalances).set(data).where(eq(leaveBalances.id, id));
}

export async function createLeaveApplication(data: any) {
  const db = await getDb();
  if (!db) return { insertId: 1 } as any;

  const result = await db.insert(leaveApplications).values(data).returning();
  return { insertId: result[0]?.id || 1 };
}

export async function getLeaveApplicationsByEmployee(employeeId: number) {
  const db = await getDb();
  if (!db) return [];

  return await db
    .select()
    .from(leaveApplications)
    .where(eq(leaveApplications.employeeId, employeeId))
    .orderBy(desc(leaveApplications.createdAt));
}

export async function getLeaveApplicationById(id: number) {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db
    .select()
    .from(leaveApplications)
    .where(eq(leaveApplications.id, id))
    .limit(1);

  return result.length > 0 ? result[0] : undefined;
}

export async function updateLeaveApplication(id: number, data: any) {
  const db = await getDb();
  if (!db) return { affectedRows: 1 } as any;

  return await db
    .update(leaveApplications)
    .set(data)
    .where(eq(leaveApplications.id, id));
}

export async function initializeLeaveBalancesForEmployee(employeeId: number, year: number) {
  const db = await getDb();
  if (!db) return;

  const leaveTypesList = await getLeaveTypes();
  const defaultTypes = [
    { name: "Casual", defaultDaysPerYear: 12 },
    { name: "Sick", defaultDaysPerYear: 12 },
    { name: "Earned", defaultDaysPerYear: 15 },
    { name: "WFH", defaultDaysPerYear: 30 },
    { name: "Loss of Pay", defaultDaysPerYear: 99 }
  ];

  for (const dt of defaultTypes) {
    let typeId = 0;
    const existingType = leaveTypesList.find(lt => lt.name === dt.name);
    if (existingType) {
      typeId = existingType.id;
    } else {
      const res = await createLeaveType({
        name: dt.name,
        description: `${dt.name} Leave`,
        defaultDaysPerYear: dt.defaultDaysPerYear,
        isCarryOver: false
      });
      typeId = (res as any).insertId || 0;
      if (!typeId && Array.isArray(res) && res[0]) {
        typeId = (res[0] as any).insertId || 0;
      }
    }

    if (typeId) {
      const existingBalance = await getLeaveBalance(employeeId, typeId, year);
      if (!existingBalance) {
        await createLeaveBalance({
          employeeId,
          leaveTypeId: typeId,
          year,
          totalDays: dt.defaultDaysPerYear,
          usedDays: "0.00",
          carriedOverDays: "0.00"
        });
      }
    }
  }
}

// ===== Location History =====

export async function createLocationHistory(data: any) {
  const db = await getDb();
  if (!db) return { insertId: 1 } as any;

  const result = await db.insert(locationHistory).values(data).returning();
  return { insertId: result[0]?.id || 1 };
}

export async function getLocationHistoryByEmployee(
  employeeId: number,
  limit: number = 50
) {
  const db = await getDb();
  if (!db) return [];

  return await db
    .select()
    .from(locationHistory)
    .where(eq(locationHistory.employeeId, employeeId))
    .orderBy(desc(locationHistory.createdAt))
    .limit(limit);
}

// ===== System Settings =====

export async function getSystemSetting(key: string) {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, key))
    .limit(1);

  return result.length > 0 ? result[0] : undefined;
}

export async function setSystemSetting(key: string, value: string, type: "string" | "number" | "boolean" | "json" = "string") {
  const db = await getDb();
  if (!db) return { affectedRows: 1 } as any;

  const existing = await getSystemSetting(key);
  if (existing) {
    return await db
      .update(systemSettings)
      .set({ value, type })
      .where(eq(systemSettings.key, key));
  } else {
    const result = await db.insert(systemSettings).values({ key, value, type: type as any }).returning();
    return { affectedRows: 1 };
  }
}

// ===== Departments =====

export async function getDepartments() {
  const db = await getDb();
  if (!db) {
    return [
      { id: 1, name: "Engineering", description: "Product Engineering" },
      { id: 2, name: "Product", description: "Product Management" },
      { id: 3, name: "HR", description: "Human Resources" },
      { id: 4, name: "Marketing", description: "Marketing and PR" },
      { id: 5, name: "Sales", description: "Sales and BD" },
    ];
  }

  return await db.select().from(departments);
}

export async function createDepartment(data: any) {
  const db = await getDb();
  if (!db) return { insertId: 1 } as any;

  const result = await db.insert(departments).values(data).returning();
  return { insertId: result[0]?.id || 1 };
}
