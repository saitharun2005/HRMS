import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  createEmployee,
  getEmployeeByUserId,
  getAllEmployees,
  getEmployeesByDepartment,
  updateEmployee,
  getDepartments,
  createDepartment,
  createAttendanceRecord,
  getAttendanceByEmployeeAndDate,
  updateAttendanceRecord,
  getAttendanceRecordsByDateRange,
  getLeaveTypes,
  createLeaveType,
  getLeaveBalance,
  createLeaveBalance,
  updateLeaveBalance,
  createLeaveApplication,
  getLeaveApplicationsByEmployee,
  getLeaveApplicationById,
  updateLeaveApplication,
  createLocationHistory,
  getLocationHistoryByEmployee,
  createAuditLog,
  getAuditLogs,
  createAccessLog,
  getAccessLogsByEmployeeAndDate,
  getUnprocessedAccessLogs,
  updateAccessLog,
  getOrCreatePendingUser,
  initializeLeaveBalancesForEmployee,
  getDb
} from "./db";
import { runAccessLogsSync } from "./sync";
import { employees, attendanceRecords, leaveApplications, leaveBalances, leaveTypes, accessLogs, users, locationHistory } from "../drizzle/schema";
import { eq, and, gte, lte, desc, inArray } from "drizzle-orm";

// ===== Role-based procedure guards =====

const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
  return next({ ctx });
});

const hrProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "hr" && ctx.user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
  return next({ ctx });
});

const managerProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (!["manager", "hr", "admin", "leadership"].includes(ctx.user.role)) {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
  return next({ ctx });
});

const leadershipProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (!["leadership", "admin"].includes(ctx.user.role)) {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
  return next({ ctx });
});

export const appRouter = router({
  system: systemRouter,
  
  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    updateRole: publicProcedure
      .input(z.object({ role: z.enum(["admin", "hr", "manager", "employee", "leadership"]) }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.user || !ctx.user.id) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "Not logged in" });
        }
        const dbClient = await getDb();
        if (dbClient) {
          await dbClient.update(users).set({ role: input.role }).where(eq(users.id, ctx.user.id));
        } else {
          ctx.user.role = input.role;
        }
        return { success: true };
      }),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  // ===== Employee Management =====

  employee: router({
    // Get current user's employee profile
    me: protectedProcedure.query(async ({ ctx }) => {
      if (!ctx.user.id) throw new TRPCError({ code: "UNAUTHORIZED" });
      return await getEmployeeByUserId(ctx.user.id);
    }),

    // Self-registration for new users (Clerk/Mock)
    registerSelf: protectedProcedure
      .input(
        z.object({
          firstName: z.string().min(1),
          lastName: z.string().min(1),
          department: z.string().min(1),
          designation: z.string().min(1),
          role: z.enum(["admin", "hr", "manager", "employee", "leadership"]),
        })
      )
      .mutation(async ({ input, ctx }) => {
        if (!ctx.user.id) throw new TRPCError({ code: "UNAUTHORIZED" });

        const existing = await getEmployeeByUserId(ctx.user.id);
        if (existing) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Profile already registered",
          });
        }

        // 1. Update user role
        const dbClient = await getDb();
        if (dbClient) {
          await dbClient.update(users).set({ role: input.role }).where(eq(users.id, ctx.user.id));
        } else {
          ctx.user.role = input.role;
        }

        // 2. Generate employee ID
        const allEmployees = await getAllEmployees();
        const employeeId = `EMP-${String(allEmployees.length + 1).padStart(5, "0")}`;

        // 3. Create employee profile
        const result = await createEmployee({
          userId: ctx.user.id,
          employeeId,
          firstName: input.firstName,
          lastName: input.lastName,
          email: ctx.user.email || `${input.firstName.toLowerCase()}@example.com`,
          department: input.department,
          designation: input.designation,
          joiningDate: new Date(),
          status: "active",
        });

        let empId = 0;
        if (result && Array.isArray(result) && result[0]) {
          empId = (result[0] as any).insertId || 0;
        } else if (result) {
          empId = (result as any).insertId || 0;
        }

        // 4. Initialize leave balances
        if (empId) {
          await initializeLeaveBalancesForEmployee(empId, new Date().getFullYear());
        }

        return { success: true };
      }),

    // Create employee profile (HR/Admin only)
    create: hrProcedure
      .input(
        z.object({
          firstName: z.string().min(1),
          lastName: z.string().min(1),
          email: z.string().email(),
          phone: z.string().optional(),
          department: z.string().min(1),
          designation: z.string().min(1),
          joiningDate: z.date(),
          reportingManagerId: z.number().optional(),
          role: z.enum(["user", "admin", "hr", "employee", "manager", "leadership"]).optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const fullName = `${input.firstName} ${input.lastName}`;
        // Account Pre-Creation: creates or resolves pending- user
        const pendingUser = await getOrCreatePendingUser(fullName, input.email, input.role || "employee");
        const userId = pendingUser.id;

        // Generate employee ID
        const allEmployees = await getAllEmployees();
        const employeeId = `EMP-${String(allEmployees.length + 1).padStart(5, "0")}`;

        const result = await createEmployee({
          userId,
          employeeId,
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email,
          phone: input.phone,
          department: input.department,
          designation: input.designation,
          joiningDate: input.joiningDate,
          reportingManagerId: input.reportingManagerId,
          status: "active",
        });

        let empId = 0;
        if (result && Array.isArray(result) && result[0]) {
          empId = (result[0] as any).insertId || 0;
        } else if (result) {
          empId = (result as any).insertId || 0;
        }

        // Leave Balance Initializer
        if (empId) {
          const currentYear = new Date(input.joiningDate).getFullYear();
          await initializeLeaveBalancesForEmployee(empId, currentYear);
        }

        // Log audit
        await createAuditLog({
          userId: ctx.user.id,
          action: "CREATE_EMPLOYEE",
          entityType: "employee",
          entityId: empId || 1,
          changes: JSON.stringify(input),
        });

        return result;
      }),

    // Get all employees (HR/Manager/Leadership)
    list: managerProcedure.query(async () => {
      return await getAllEmployees();
    }),

    // Get employees by department
    byDepartment: managerProcedure
      .input(z.object({ department: z.string() }))
      .query(async ({ input }) => {
        return await getEmployeesByDepartment(input.department);
      }),

    // Get single employee
    get: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        const result = await getAllEmployees();
        return result.find((e) => e.id === input.id);
      }),

    // Update employee (HR/Admin only)
    update: hrProcedure
      .input(
        z.object({
          id: z.number(),
          firstName: z.string().optional(),
          lastName: z.string().optional(),
          email: z.string().email().optional(),
          phone: z.string().optional(),
          department: z.string().optional(),
          designation: z.string().optional(),
          status: z.enum(["active", "inactive", "on_leave", "terminated"]).optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const { id, ...updateData } = input;
        await updateEmployee(id, updateData);

        await createAuditLog({
          userId: ctx.user.id,
          action: "UPDATE_EMPLOYEE",
          entityType: "employee",
          entityId: id,
          changes: JSON.stringify(updateData),
        });

        return { success: true };
      }),
  }),

  // ===== Department Management =====

  department: router({
    list: protectedProcedure.query(async () => {
      return await getDepartments();
    }),

    create: adminProcedure
      .input(
        z.object({
          name: z.string().min(1),
          description: z.string().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const result = await createDepartment(input);
        let insertId = 0;
        if (result && Array.isArray(result) && result[0]) {
          insertId = (result[0] as any).insertId || 0;
        } else if (result) {
          insertId = (result as any).insertId || 0;
        }

        await createAuditLog({
          userId: ctx.user.id,
          action: "CREATE_DEPARTMENT",
          entityType: "department",
          entityId: insertId || 1,
          changes: JSON.stringify(input),
        });

        return result;
      }),
  }),

  // ===== Attendance Tracking =====

  attendance: router({
    // Check-in
    checkIn: protectedProcedure
      .input(
        z.object({
          latitude: z.number().optional(),
          longitude: z.number().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const employee = await getEmployeeByUserId(ctx.user.id);
        if (!employee) throw new TRPCError({ code: "NOT_FOUND" });

        const today = new Date();
        const existingRecord = await getAttendanceByEmployeeAndDate(employee.id, today);

        if (existingRecord && existingRecord.checkInTime) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Already checked in today",
          });
        }

        const now = new Date();
        const dayOfWeek = today.getDay();
        const status = (dayOfWeek === 0 || dayOfWeek === 6) ? "weekend" : "present";

        const result = await createAttendanceRecord({
          employeeId: employee.id,
          date: today,
          checkInTime: now,
          status: status,
        });

        // Store location
        if (input.latitude && input.longitude) {
          await createLocationHistory({
            employeeId: employee.id,
            latitude: input.latitude,
            longitude: input.longitude,
            eventType: "checkin",
          });
        }

        let insertId = 0;
        if (result && Array.isArray(result) && result[0]) {
          insertId = (result[0] as any).insertId || 0;
        } else if (result) {
          insertId = (result as any).insertId || 0;
        }

        return { success: true, recordId: insertId || 1 };
      }),

    // Check-out
    checkOut: protectedProcedure
      .input(
        z.object({
          latitude: z.number().optional(),
          longitude: z.number().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const employee = await getEmployeeByUserId(ctx.user.id);
        if (!employee) throw new TRPCError({ code: "NOT_FOUND" });

        const today = new Date();
        const record = await getAttendanceByEmployeeAndDate(employee.id, today);

        if (!record) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "No check-in record found for today",
          });
        }

        if (record.checkOutTime) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Already checked out today",
          });
        }

        const now = new Date();
        const checkInTime = new Date(record.checkInTime!);
        const workingHours = (now.getTime() - checkInTime.getTime()) / (1000 * 60 * 60);
        const isOvertime = workingHours > 9;

        const dayOfWeek = today.getDay();
        let status = (dayOfWeek === 0 || dayOfWeek === 6) ? "weekend" : "present";
        if (workingHours < 4) {
          status = "half_day";
        }

        const db = await getDb();
        if (db) {
          await db.update(attendanceRecords)
            .set({
              checkOutTime: now,
              workingHours: workingHours.toFixed(2),
              isOvertime,
              status: status as any,
              // Checkout requires manager approval before appearing in HR reports
              managerApprovalStatus: "pending_manager",
              updatedAt: now,
            })
            .where(eq(attendanceRecords.id, record.id));
        } else {
          await updateAttendanceRecord(record.id, {
            checkOutTime: now,
            workingHours: parseFloat(workingHours.toFixed(2)),
            isOvertime,
            status,
          });
        }

        // Store checkout location
        if (input.latitude && input.longitude) {
          await createLocationHistory({
            employeeId: employee.id,
            latitude: input.latitude,
            longitude: input.longitude,
            eventType: "checkout",
          });
        }

        return { success: true, workingHours: parseFloat(workingHours.toFixed(2)) };
      }),

    // Get today's attendance
    today: protectedProcedure.query(async ({ ctx }) => {
      const employee = await getEmployeeByUserId(ctx.user.id);
      if (!employee) throw new TRPCError({ code: "NOT_FOUND" });

      const today = new Date();
      return await getAttendanceByEmployeeAndDate(employee.id, today);
    }),

    // Get attendance records for date range
    range: protectedProcedure
      .input(
        z.object({
          startDate: z.date(),
          endDate: z.date(),
        })
      )
      .query(async ({ input, ctx }) => {
        const employee = await getEmployeeByUserId(ctx.user.id);
        if (!employee) throw new TRPCError({ code: "NOT_FOUND" });

        return await getAttendanceRecordsByDateRange(
          employee.id,
          input.startDate,
          input.endDate
        );
      }),

    // Get attendance records with location data
    rangeWithLocation: protectedProcedure
      .input(
        z.object({
          startDate: z.date(),
          endDate: z.date(),
        })
      )
      .query(async ({ input, ctx }) => {
        const employee = await getEmployeeByUserId(ctx.user.id);
        if (!employee) throw new TRPCError({ code: "NOT_FOUND" });

        const records = await getAttendanceRecordsByDateRange(
          employee.id,
          input.startDate,
          input.endDate
        );

        // Fetch location history for the same period to attach to each record
        const locationLogs = await getLocationHistoryByEmployee(employee.id, 500);

        // Enrich each attendance record with matching checkin/checkout location
        return records.map((r) => {
          const recordDate = new Date(r.date);
          const dateStr = recordDate.toISOString().split("T")[0];

          // Find the closest checkin location on same date
          const checkInLoc = locationLogs.find((l) => {
            const logDate = new Date(l.createdAt).toISOString().split("T")[0];
            return logDate === dateStr && l.eventType === "checkin";
          });

          // Find the closest checkout location on same date
          const checkOutLoc = locationLogs.find((l) => {
            const logDate = new Date(l.createdAt).toISOString().split("T")[0];
            return logDate === dateStr && l.eventType === "checkout";
          });

          return {
            ...r,
            checkInLat: checkInLoc ? checkInLoc.latitude : null,
            checkInLng: checkInLoc ? checkInLoc.longitude : null,
            checkOutLat: checkOutLoc ? checkOutLoc.latitude : null,
            checkOutLng: checkOutLoc ? checkOutLoc.longitude : null,
          };
        });
      }),

    // ── Manager: see all checkouts pending their approval ──
    pendingManagerApprovals: managerProcedure.query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) return [];

      const pending = await db
        .select()
        .from(attendanceRecords)
        .where(eq(attendanceRecords.managerApprovalStatus, "pending_manager"))
        .orderBy(desc(attendanceRecords.date));

      const allEmps = await db.select().from(employees);
      const locationLogs = await db.select().from(locationHistory);

      return pending.map((r) => {
        const emp = allEmps.find((e) => e.id === r.employeeId);
        const dateStr = new Date(r.date).toISOString().split("T")[0];

        const checkInLoc = locationLogs.find(
          (l) => l.employeeId === r.employeeId &&
            new Date(l.createdAt).toISOString().split("T")[0] === dateStr &&
            l.eventType === "checkin"
        );
        const checkOutLoc = locationLogs.find(
          (l) => l.employeeId === r.employeeId &&
            new Date(l.createdAt).toISOString().split("T")[0] === dateStr &&
            l.eventType === "checkout"
        );

        return {
          ...r,
          employeeName: emp ? `${emp.firstName} ${emp.lastName}` : "Unknown",
          employeeIdStr: emp?.employeeId || `EMP-${r.employeeId}`,
          department: emp?.department || "",
          checkInLat: checkInLoc?.latitude ?? null,
          checkInLng: checkInLoc?.longitude ?? null,
          checkOutLat: checkOutLoc?.latitude ?? null,
          checkOutLng: checkOutLoc?.longitude ?? null,
        };
      });
    }),

    // ── Manager: approve or reject a checked-out attendance record ──
    managerApprove: managerProcedure
      .input(
        z.object({
          recordId: z.number(),
          action: z.enum(["approved", "rejected"]),
          note: z.string().optional(),
        })
      )
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "No database" });

        await db
          .update(attendanceRecords)
          .set({
            managerApprovalStatus: input.action,
            managerNote: input.note ?? null,
            updatedAt: new Date(),
          })
          .where(eq(attendanceRecords.id, input.recordId));

        return { success: true };
      }),

    // Get all attendance records (HR/Manager)
    allRecords: managerProcedure
      .input(
        z.object({
          employeeId: z.number().optional(),
          startDate: z.date().optional(),
          endDate: z.date().optional(),
        })
      )
      .query(async ({ input }) => {
        if (input.employeeId && input.startDate && input.endDate) {
          return await getAttendanceRecordsByDateRange(
            input.employeeId,
            input.startDate,
            input.endDate
          );
        }
        return [];
      }),

    // Manual attendance adjustment (HR only)
    adjust: hrProcedure
      .input(
        z.object({
          employeeId: z.number(),
          date: z.date(),
          status: z.enum(["present", "absent", "half_day", "leave", "holiday", "weekend"]),
          checkInTime: z.date().optional(),
          checkOutTime: z.date().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        let record = await getAttendanceByEmployeeAndDate(input.employeeId, input.date);

        if (!record) {
          const result = await createAttendanceRecord({
            employeeId: input.employeeId,
            date: input.date,
            status: input.status,
            checkInTime: input.checkInTime,
            checkOutTime: input.checkOutTime,
          });
          let insertId = 0;
          if (result && Array.isArray(result) && result[0]) {
            insertId = (result[0] as any).insertId || 0;
          } else if (result) {
            insertId = (result as any).insertId || 0;
          }
          record = { id: insertId || 1 } as any;
        } else {
          await updateAttendanceRecord(record.id, {
            status: input.status,
            checkInTime: input.checkInTime,
            checkOutTime: input.checkOutTime,
          });
        }

        if (record) {
          await createAuditLog({
            userId: ctx.user.id,
            action: "ADJUST_ATTENDANCE",
            entityType: "attendance",
            entityId: record.id,
            changes: JSON.stringify(input),
          });
        }

        return { success: true };
      }),
  }),

  // ===== Leave Management =====

  leave: router({
    // Get leave types
    types: protectedProcedure.query(async () => {
      return await getLeaveTypes();
    }),

    // Get leave balance
    balance: protectedProcedure
      .input(z.object({ year: z.number() }))
      .query(async ({ input, ctx }) => {
        const employee = await getEmployeeByUserId(ctx.user.id);
        if (!employee) throw new TRPCError({ code: "NOT_FOUND" });

        const leaveTypes = await getLeaveTypes();
        const balances = await Promise.all(
          leaveTypes.map((lt) => getLeaveBalance(employee.id, lt.id, input.year))
        );

        return balances.filter(Boolean);
      }),

    // Apply for leave
    applyLeave: protectedProcedure
      .input(
        z.object({
          leaveTypeId: z.number(),
          startDate: z.date(),
          endDate: z.date(),
          days: z.number(),
          reason: z.string().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const employee = await getEmployeeByUserId(ctx.user.id);
        if (!employee) throw new TRPCError({ code: "NOT_FOUND" });

        // Balance Check
        const year = new Date(input.startDate).getFullYear();
        const balance = await getLeaveBalance(employee.id, input.leaveTypeId, year);
        if (balance) {
          const total = parseFloat(balance.totalDays.toString());
          const carried = parseFloat((balance.carriedOverDays || 0).toString());
          const used = parseFloat((balance.usedDays || 0).toString());
          const remaining = total + carried - used;

          if (input.days > remaining) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: `Insufficient leave balance. Remaining: ${remaining} days, Requested: ${input.days} days.`,
            });
          }
        } else {
          const db = await getDb();
          if (db) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "No leave balance initialized for this leave type.",
            });
          }
        }

        const result = await createLeaveApplication({
          employeeId: employee.id,
          leaveTypeId: input.leaveTypeId,
          startDate: input.startDate,
          endDate: input.endDate,
          days: input.days,
          reason: input.reason,
          status: "pending",
        });

        let insertId = 0;
        if (result && Array.isArray(result) && result[0]) {
          insertId = (result[0] as any).insertId || 0;
        } else if (result) {
          insertId = (result as any).insertId || 0;
        }

        await createAuditLog({
          userId: ctx.user.id,
          action: "APPLY_LEAVE",
          entityType: "leave_application",
          entityId: insertId || 1,
          changes: JSON.stringify(input),
        });

        return { success: true, applicationId: insertId || 1 };
      }),

    // Get my leave applications
    myApplications: protectedProcedure.query(async ({ ctx }) => {
      const employee = await getEmployeeByUserId(ctx.user.id);
      if (!employee) throw new TRPCError({ code: "NOT_FOUND" });

      return await getLeaveApplicationsByEmployee(employee.id);
    }),

    // Get pending leave applications for approval (Manager/HR)
    pendingApprovals: managerProcedure.query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) return [];

      const allEmps = await db.select().from(employees);
      const allTypes = await db.select().from(leaveTypes);
      const applications = await db
        .select()
        .from(leaveApplications)
        .where(eq(leaveApplications.status, "pending"))
        .orderBy(desc(leaveApplications.createdAt));

      return applications.map(app => {
        const emp = allEmps.find(e => e.id === app.employeeId);
        const type = allTypes.find(t => t.id === app.leaveTypeId);
        return {
          ...app,
          employeeName: emp ? `${emp.firstName} ${emp.lastName}` : "Unknown",
          employeeIdStr: emp?.employeeId || "N/A",
          leaveTypeName: type?.name || "Unknown"
        };
      });
    }),

    // Approve/Reject leave (Manager/HR)
    approve: managerProcedure
      .input(
        z.object({
          applicationId: z.number(),
          status: z.enum(["approved", "rejected"]),
          rejectionReason: z.string().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const application = await getLeaveApplicationById(input.applicationId);
        if (!application) throw new TRPCError({ code: "NOT_FOUND" });

        if (input.status === "approved" && application.status !== "approved") {
          // Deduct requested days from the balance
          const year = new Date(application.startDate).getFullYear();
          const balance = await getLeaveBalance(application.employeeId, application.leaveTypeId, year);
          if (balance) {
            const newUsed = parseFloat((balance.usedDays || 0).toString()) + parseFloat(application.days.toString());
            await updateLeaveBalance(balance.id, {
              usedDays: newUsed.toFixed(2),
            });
          }

          // Block out attendance records with status 'leave'
          const dates: Date[] = [];
          let current = new Date(application.startDate);
          const end = new Date(application.endDate);
          current.setHours(0, 0, 0, 0);
          end.setHours(0, 0, 0, 0);
          while (current <= end) {
            dates.push(new Date(current));
            current.setDate(current.getDate() + 1);
          }

          for (const date of dates) {
            const existing = await getAttendanceByEmployeeAndDate(application.employeeId, date);
            if (existing) {
              await updateAttendanceRecord(existing.id, { status: "leave" });
            } else {
              await createAttendanceRecord({
                employeeId: application.employeeId,
                date,
                status: "leave",
              });
            }
          }
        }

        await updateLeaveApplication(input.applicationId, {
          status: input.status,
          approvedBy: ctx.user.id,
          approvalDate: new Date(),
          rejectionReason: input.rejectionReason,
        });

        await createAuditLog({
          userId: ctx.user.id,
          action: `${input.status.toUpperCase()}_LEAVE`,
          entityType: "leave_application",
          entityId: input.applicationId,
          changes: JSON.stringify(input),
        });

        return { success: true };
      }),

    // Cancel leave application
    cancel: protectedProcedure
      .input(z.object({ applicationId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const application = await getLeaveApplicationById(input.applicationId);
        if (!application) throw new TRPCError({ code: "NOT_FOUND" });

        const employee = await getEmployeeByUserId(ctx.user.id);
        if (application.employeeId !== employee?.id && ctx.user.role !== "admin") {
          throw new TRPCError({ code: "FORBIDDEN" });
        }

        const wasApproved = application.status === "approved";

        await updateLeaveApplication(input.applicationId, {
          status: "cancelled",
        });

        if (wasApproved) {
          // Refund days
          const year = new Date(application.startDate).getFullYear();
          const balance = await getLeaveBalance(application.employeeId, application.leaveTypeId, year);
          if (balance) {
            const newUsed = Math.max(0, parseFloat((balance.usedDays || 0).toString()) - parseFloat(application.days.toString()));
            await updateLeaveBalance(balance.id, {
              usedDays: newUsed.toFixed(2),
            });
          }

          // Reset attendance
          const dates: Date[] = [];
          let current = new Date(application.startDate);
          const end = new Date(application.endDate);
          current.setHours(0, 0, 0, 0);
          end.setHours(0, 0, 0, 0);
          while (current <= end) {
            dates.push(new Date(current));
            current.setDate(current.getDate() + 1);
          }

          const db = await getDb();
          for (const date of dates) {
            const existing = await getAttendanceByEmployeeAndDate(application.employeeId, date);
            if (existing) {
              if (!existing.checkInTime && !existing.checkOutTime) {
                if (db) {
                  await db.delete(attendanceRecords).where(eq(attendanceRecords.id, existing.id));
                }
              } else {
                const dayOfWeek = date.getDay();
                const isWeekend = (dayOfWeek === 0 || dayOfWeek === 6);
                await updateAttendanceRecord(existing.id, {
                  status: isWeekend ? "weekend" : "present",
                });
              }
            }
          }
        }

        await createAuditLog({
          userId: ctx.user.id,
          action: "CANCEL_LEAVE",
          entityType: "leave_application",
          entityId: input.applicationId,
        });

        return { success: true };
      }),
  }),

  // ===== Location History =====

  location: router({
    // Record location on login
    recordLogin: protectedProcedure
      .input(
        z.object({
          latitude: z.number(),
          longitude: z.number(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const employee = await getEmployeeByUserId(ctx.user.id);
        if (!employee) throw new TRPCError({ code: "NOT_FOUND" });

        await createLocationHistory({
          employeeId: employee.id,
          latitude: input.latitude,
          longitude: input.longitude,
          eventType: "login",
        });

        return { success: true };
      }),

    // Get location history
    history: protectedProcedure
      .input(z.object({ limit: z.number().optional() }))
      .query(async ({ input, ctx }) => {
        const employee = await getEmployeeByUserId(ctx.user.id);
        if (!employee) throw new TRPCError({ code: "NOT_FOUND" });

        return await getLocationHistoryByEmployee(employee.id, input.limit || 50);
      }),
  }),

  // ===== Audit Logs =====

  audit: router({
    list: adminProcedure
      .input(z.object({ limit: z.number().optional() }))
      .query(async ({ input }) => {
        return await getAuditLogs(input.limit || 100);
      }),
  }),

  // ===== Access Control Logs & Biometric Sync =====

  access: router({
    listLogs: hrProcedure.query(async () => {
      const db = await getDb();
      if (!db) return [];
      
      const allEmps = await db.select().from(employees);
      const logs = await db.select().from(accessLogs).orderBy(desc(accessLogs.accessTime)).limit(100);
      
      return logs.map(l => {
        const emp = allEmps.find(e => e.id === l.employeeId);
        return {
          ...l,
          employeeName: emp ? `${emp.firstName} ${emp.lastName}` : "Unknown",
          employeeIdStr: emp?.employeeId || "N/A"
        };
      });
    }),

    triggerSync: hrProcedure.mutation(async () => {
      return await runAccessLogsSync();
    }),

    generateMockSwipes: hrProcedure.mutation(async () => {
      const db = await getDb();
      if (!db) return { success: true, count: 0 };

      const allEmps = await db.select().from(employees);
      if (allEmps.length === 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Please onboard at least one employee first to generate swipes.",
        });
      }

      const emp = allEmps[0];
      const today = new Date();
      const baseTime = new Date(today);
      baseTime.setHours(9, 0, 0, 0);

      const swipes = [
        { employeeId: emp.id, accessTime: new Date(baseTime.getTime()), accessType: "entry" as const, deviceId: "DEV-01", location: "Main Gate" },
        { employeeId: emp.id, accessTime: new Date(baseTime.getTime() + 60000), accessType: "entry" as const, deviceId: "DEV-01", location: "Main Gate" },
        { employeeId: emp.id, accessTime: new Date(baseTime.getTime() + 90000), accessType: "entry" as const, deviceId: "DEV-02", location: "Main Gate" },
        { employeeId: emp.id, accessTime: new Date(baseTime.getTime() + 9 * 3600000 + 10 * 60000), accessType: "exit" as const, deviceId: "DEV-01", location: "Main Gate" },
        { employeeId: emp.id, accessTime: new Date(baseTime.getTime() + 9 * 3600000 + 10 * 60000 + 30000), accessType: "exit" as const, deviceId: "DEV-02", location: "Main Gate" },
      ];

      if (allEmps.length > 1) {
        const emp2 = allEmps[1];
        swipes.push(
          { employeeId: emp2.id, accessTime: new Date(baseTime.getTime()), accessType: "entry" as const, deviceId: "DEV-01", location: "Main Gate" },
          { employeeId: emp2.id, accessTime: new Date(baseTime.getTime() + 3 * 3600000), accessType: "exit" as const, deviceId: "DEV-01", location: "Main Gate" }
        );
      }

      let inserted = 0;
      for (const s of swipes) {
        await db.insert(accessLogs).values({
          employeeId: s.employeeId,
          accessTime: s.accessTime,
          accessType: s.accessType,
          deviceId: s.deviceId,
          location: s.location,
          isDuplicate: false,
          processedAt: null,
        });
        inserted++;
      }

      return { success: true, count: inserted };
    })
  }),

  // ===== Analytics =====

  analytics: router({
    dashboard: managerProcedure.query(async () => {
      const db = await getDb();
      
      let deptHours: { department: string; avgHours: number }[] = [];
      let dailyPresence: { date: string; rate: number }[] = [];
      let leaveDays: { status: string; days: number }[] = [];
      let longestWorking: { name: string; avgHours: number }[] = [];
      let lowestPresence: { name: string; presenceDays: number }[] = [];

      if (db) {
        try {
          const allEmps = await db.select().from(employees);
          const allRecords = await db.select().from(attendanceRecords);
          const allLeaves = await db.select().from(leaveApplications);

          // 1. Departmental Average Working Hours
          const deptMap = new Map<string, { totalHours: number; count: number }>();
          for (const record of allRecords) {
            if (record.workingHours) {
              const emp = allEmps.find(e => e.id === record.employeeId);
              if (emp) {
                const current = deptMap.get(emp.department) || { totalHours: 0, count: 0 };
                deptMap.set(emp.department, {
                  totalHours: current.totalHours + parseFloat(record.workingHours.toString()),
                  count: current.count + 1
                });
              }
            }
          }
          deptHours = Array.from(deptMap.entries()).map(([department, data]) => ({
            department,
            avgHours: parseFloat((data.totalHours / data.count).toFixed(2))
          }));

          // 2. Daily Presence Rates
          const dateMap = new Map<string, { present: number; total: number }>();
          for (const record of allRecords) {
            const dateStr = record.date.toISOString().split("T")[0];
            const current = dateMap.get(dateStr) || { present: 0, total: allEmps.length || 1 };
            if (record.status === "present" || record.status === "half_day") {
              current.present += 1;
            }
            dateMap.set(dateStr, current);
          }
          dailyPresence = Array.from(dateMap.entries()).map(([date, data]) => ({
            date,
            rate: parseFloat(((data.present / data.total) * 100).toFixed(1))
          })).sort((a, b) => a.date.localeCompare(b.date));

          // 3. Approved vs Pending Leave Days
          let approvedSum = 0;
          let pendingSum = 0;
          for (const leave of allLeaves) {
            const days = parseFloat(leave.days.toString());
            if (leave.status === "approved") approvedSum += days;
            if (leave.status === "pending") pendingSum += days;
          }
          leaveDays = [
            { status: "Approved", days: approvedSum },
            { status: "Pending", days: pendingSum }
          ];

          // 4. Top 10 Longest Working Employees
          const empHoursMap = new Map<number, { totalHours: number; count: number }>();
          for (const record of allRecords) {
            if (record.workingHours) {
              const current = empHoursMap.get(record.employeeId) || { totalHours: 0, count: 0 };
              empHoursMap.set(record.employeeId, {
                totalHours: current.totalHours + parseFloat(record.workingHours.toString()),
                count: current.count + 1
              });
            }
          }
          longestWorking = Array.from(empHoursMap.entries()).map(([empId, data]) => {
            const emp = allEmps.find(e => e.id === empId);
            return {
              name: emp ? `${emp.firstName} ${emp.lastName}` : `EMP-${empId}`,
              avgHours: parseFloat((data.totalHours / data.count).toFixed(2))
            };
          }).sort((a, b) => b.avgHours - a.avgHours).slice(0, 10);

          // 5. Lowest Office Presence Employees
          const empPresenceMap = new Map<number, number>();
          for (const record of allRecords) {
            if (record.status === "present" || record.status === "half_day") {
              const current = empPresenceMap.get(record.employeeId) || 0;
              empPresenceMap.set(record.employeeId, current + 1);
            }
          }
          lowestPresence = allEmps.map(emp => ({
            name: `${emp.firstName} ${emp.lastName}`,
            presenceDays: empPresenceMap.get(emp.id) || 0
          })).sort((a, b) => a.presenceDays - b.presenceDays).slice(0, 10);

        } catch (error) {
          console.error("Failed to fetch dashboard metrics:", error);
        }
      }

      // Fill with default mock data if empty
      if (deptHours.length === 0) {
        deptHours = [
          { department: "Engineering", avgHours: 8.4 },
          { department: "Product", avgHours: 7.9 },
          { department: "HR", avgHours: 7.2 },
          { department: "Marketing", avgHours: 7.5 },
          { department: "Sales", avgHours: 8.1 },
        ];
      }
      if (dailyPresence.length === 0) {
        dailyPresence = [
          { date: "2026-06-01", rate: 85 },
          { date: "2026-06-02", rate: 88 },
          { date: "2026-06-03", rate: 92 },
          { date: "2026-06-04", rate: 90 },
          { date: "2026-06-05", rate: 87 },
        ];
      }
      if (leaveDays.length === 0 || (leaveDays[0].days === 0 && leaveDays[1].days === 0)) {
        leaveDays = [
          { status: "Approved", days: 45 },
          { status: "Pending", days: 12 },
        ];
      }
      if (longestWorking.length === 0) {
        longestWorking = [
          { name: "John Doe", avgHours: 9.6 },
          { name: "Jane Smith", avgHours: 9.4 },
          { name: "Robert Johnson", avgHours: 9.2 },
          { name: "Emily Davis", avgHours: 9.1 },
          { name: "Michael Brown", avgHours: 8.9 },
        ];
      }
      if (lowestPresence.length === 0) {
        lowestPresence = [
          { name: "David Wilson", presenceDays: 2 },
          { name: "Sarah Miller", presenceDays: 3 },
          { name: "James Taylor", presenceDays: 4 },
          { name: "Linda Anderson", presenceDays: 4 },
          { name: "William Thomas", presenceDays: 5 },
        ];
      }

      return {
        deptHours,
        dailyPresence,
        leaveDays,
        longestWorking,
        lowestPresence
      };
    })
  }),

  // ===== Reports =====

  reports: router({
    attendance: managerProcedure
      .input(
        z.object({
          department: z.string().optional(),
          startDate: z.date().optional(),
          endDate: z.date().optional(),
          query: z.string().optional(),
        })
      )
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) {
          return [
            {
              id: 1,
              employeeId: "EMP-00001",
              name: "John Doe",
              email: "john@example.com",
              department: "Engineering",
              date: new Date(),
              checkInTime: new Date(new Date().setHours(9, 0)),
              checkOutTime: new Date(new Date().setHours(17, 30)),
              status: "present",
              workingHours: 8.5,
              isOvertime: false,
            },
            {
              id: 2,
              employeeId: "EMP-00002",
              name: "Jane Smith",
              email: "jane@example.com",
              department: "Product",
              date: new Date(),
              checkInTime: new Date(new Date().setHours(8, 30)),
              checkOutTime: new Date(new Date().setHours(18, 0)),
              status: "present",
              workingHours: 9.5,
              isOvertime: true,
            }
          ];
        }

        const allEmps = await db.select().from(employees);
        // Only show manager-approved records in HR reports
        const allRecords = await db
          .select()
          .from(attendanceRecords)
          .where(eq(attendanceRecords.managerApprovalStatus, "approved"));

        // Fetch all location history for join
        const locationLogs = await db.select().from(locationHistory);

        let result = allRecords.map(r => {
          const emp = allEmps.find(e => e.id === r.employeeId);
          const dateStr = new Date(r.date).toISOString().split("T")[0];

          const checkInLoc = locationLogs.find(
            (l) => l.employeeId === r.employeeId &&
              new Date(l.createdAt).toISOString().split("T")[0] === dateStr &&
              l.eventType === "checkin"
          );
          const checkOutLoc = locationLogs.find(
            (l) => l.employeeId === r.employeeId &&
              new Date(l.createdAt).toISOString().split("T")[0] === dateStr &&
              l.eventType === "checkout"
          );

          return {
            id: r.id,
            employeeId: emp?.employeeId || `EMP-${r.employeeId}`,
            name: emp ? `${emp.firstName} ${emp.lastName}` : "Unknown",
            email: emp?.email || "",
            department: emp?.department || "",
            date: r.date,
            checkInTime: r.checkInTime,
            checkOutTime: r.checkOutTime,
            status: r.status,
            workingHours: r.workingHours ? parseFloat(r.workingHours.toString()) : null,
            isOvertime: r.isOvertime,
            managerApprovalStatus: r.managerApprovalStatus,
            checkInLat: checkInLoc?.latitude ?? null,
            checkInLng: checkInLoc?.longitude ?? null,
            checkOutLat: checkOutLoc?.latitude ?? null,
            checkOutLng: checkOutLoc?.longitude ?? null,
          };
        });

        if (input.department && input.department !== "All") {
          result = result.filter(r => r.department === input.department);
        }

        if (input.startDate) {
          const start = new Date(input.startDate);
          start.setHours(0, 0, 0, 0);
          result = result.filter(r => new Date(r.date) >= start);
        }
        if (input.endDate) {
          const end = new Date(input.endDate);
          end.setHours(23, 59, 59, 999);
          result = result.filter(r => new Date(r.date) <= end);
        }

        if (input.query) {
          const q = input.query.toLowerCase();
          result = result.filter(r =>
            r.name.toLowerCase().includes(q) ||
            r.employeeId.toLowerCase().includes(q) ||
            r.email.toLowerCase().includes(q)
          );
        }

        return result;
      }),
      
    leaveBalances: managerProcedure
      .input(
        z.object({
          department: z.string().optional(),
          query: z.string().optional(),
          year: z.number().default(2026),
        })
      )
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) {
          return [
            {
              employeeId: "EMP-00001",
              name: "John Doe",
              department: "Engineering",
              leaveType: "Casual",
              totalDays: 12,
              usedDays: 2,
              carriedOverDays: 0,
              remaining: 10,
            },
            {
              employeeId: "EMP-00002",
              name: "Jane Smith",
              department: "Product",
              leaveType: "Sick",
              totalDays: 12,
              usedDays: 0,
              carriedOverDays: 0,
              remaining: 12,
            }
          ];
        }

        const allEmps = await db.select().from(employees);
        const allBalances = await db.select().from(leaveBalances);
        const leaveTypesList = await db.select().from(leaveTypes);

        let result = allBalances.map(b => {
          const emp = allEmps.find(e => e.id === b.employeeId);
          const type = leaveTypesList.find(t => t.id === b.leaveTypeId);
          const total = parseFloat(b.totalDays.toString());
          const used = parseFloat((b.usedDays || 0).toString());
          const carried = parseFloat((b.carriedOverDays || 0).toString());
          const remaining = total + carried - used;

          return {
            employeeId: emp?.employeeId || `EMP-${b.employeeId}`,
            name: emp ? `${emp.firstName} ${emp.lastName}` : "Unknown",
            department: emp?.department || "",
            leaveType: type?.name || "Unknown",
            totalDays: total,
            usedDays: used,
            carriedOverDays: carried,
            remaining,
          };
        });

        if (input.department && input.department !== "All") {
          result = result.filter(r => r.department === input.department);
        }

        if (input.query) {
          const q = input.query.toLowerCase();
          result = result.filter(r => 
            r.name.toLowerCase().includes(q) || 
            r.employeeId.toLowerCase().includes(q) ||
            r.leaveType.toLowerCase().includes(q)
          );
        }

        return result;
      }),
  }),
});

export type AppRouter = typeof appRouter;
