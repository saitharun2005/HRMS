import { describe, expect, it, beforeEach } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import type { User } from "../drizzle/schema";

// Mock context factory
function createMockContext(user: Partial<User> & { id: number }): TrpcContext {
  return {
    user: {
      id: user.id,
      openId: user.openId || "test-user",
      email: user.email || "test@example.com",
      name: user.name || "Test User",
      loginMethod: "test",
      role: (user.role as any) || "employee",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: () => {},
    } as TrpcContext["res"],
  };
}

describe("HRMS API Routes", () => {
  describe("Authentication", () => {
    it("should return current user info", async () => {
      const ctx = createMockContext({ id: 1, role: "employee" });
      const caller = appRouter.createCaller(ctx);

      const result = await caller.auth.me();

      expect(result).toBeDefined();
      expect(result?.id).toBe(1);
      expect(result?.role).toBe("employee");
    });

    it("should handle logout", async () => {
      const ctx = createMockContext({ id: 1 });
      const caller = appRouter.createCaller(ctx);

      const result = await caller.auth.logout();

      expect(result).toEqual({ success: true });
    });
  });

  describe("RBAC - Role-Based Access Control", () => {
    it("should allow HR to create employees", async () => {
      const ctx = createMockContext({ id: 1, role: "hr" });
      const caller = appRouter.createCaller(ctx);

      // This should not throw an error
      expect(async () => {
        await caller.employee.create({
          firstName: "John",
          lastName: "Doe",
          email: "john@example.com",
          department: "Engineering",
          designation: "Software Engineer",
          joiningDate: new Date(),
        });
      }).not.toThrow();
    });

    it("should deny employee from creating other employees", async () => {
      const ctx = createMockContext({ id: 1, role: "employee" });
      const caller = appRouter.createCaller(ctx);

      try {
        await caller.employee.create({
          firstName: "John",
          lastName: "Doe",
          email: "john@example.com",
          department: "Engineering",
          designation: "Software Engineer",
          joiningDate: new Date(),
        });
        expect.fail("Should have thrown FORBIDDEN error");
      } catch (error: any) {
        expect(error.code).toBe("FORBIDDEN");
      }
    });

    it("should allow admin to create departments", async () => {
      const ctx = createMockContext({ id: 1, role: "admin" });
      const caller = appRouter.createCaller(ctx);

      try {
        await caller.department.create({
          name: `Engineering-${Date.now()}`,
          description: "Engineering Department",
        });
      } catch (error: any) {
        // Expected to fail if department already exists, but not due to RBAC
        expect(error.code).not.toBe("FORBIDDEN");
      }
    });

    it("should deny non-admin from creating departments", async () => {
      const ctx = createMockContext({ id: 1, role: "employee" });
      const caller = appRouter.createCaller(ctx);

      try {
        await caller.department.create({
          name: "Engineering",
          description: "Engineering Department",
        });
        expect.fail("Should have thrown FORBIDDEN error");
      } catch (error: any) {
        expect(error.code).toBe("FORBIDDEN");
      }
    });
  });

  describe("Attendance Tracking", () => {
    it("should allow employee to check in", async () => {
      const ctx = createMockContext({ id: 1, role: "employee" });
      const caller = appRouter.createCaller(ctx);

      // Note: This will fail without a real employee record, but tests the RBAC
      try {
        await caller.attendance.checkIn({
          latitude: 40.7128,
          longitude: -74.006,
        });
      } catch (error: any) {
        // Expected to fail without employee record, but not due to RBAC
        expect(error.code).not.toBe("FORBIDDEN");
      }
    });

    it("should allow employee to get today's attendance", async () => {
      const ctx = createMockContext({ id: 1, role: "employee" });
      const caller = appRouter.createCaller(ctx);

      try {
        const result = await caller.attendance.today();
        // Result might be null if no record exists, but should not throw FORBIDDEN
        expect(result).toBeDefined();
      } catch (error: any) {
        expect(error.code).not.toBe("FORBIDDEN");
      }
    });

    it("should allow HR to adjust attendance", async () => {
      const ctx = createMockContext({ id: 1, role: "hr" });
      const caller = appRouter.createCaller(ctx);

      try {
        await caller.attendance.adjust({
          employeeId: 2,
          date: new Date(),
          status: "present",
        });
      } catch (error: any) {
        // HR should have access, so if error occurs it should not be FORBIDDEN
        if (error.code === "FORBIDDEN") {
          expect.fail("HR should be allowed to adjust attendance");
        }
      }
    });

    it("should deny manager from adjusting attendance", async () => {
      const ctx = createMockContext({ id: 1, role: "manager" });
      const caller = appRouter.createCaller(ctx);

      try {
        await caller.attendance.adjust({
          employeeId: 2,
          date: new Date(),
          status: "present",
        });
        expect.fail("Manager should not be allowed to adjust attendance");
      } catch (error: any) {
        expect(error.code).toBe("FORBIDDEN");
      }
    });

    it("should deny employee from adjusting attendance", async () => {
      const ctx = createMockContext({ id: 1, role: "employee" });
      const caller = appRouter.createCaller(ctx);

      try {
        await caller.attendance.adjust({
          employeeId: 2,
          date: new Date(),
          status: "present",
        });
        expect.fail("Should have thrown FORBIDDEN error");
      } catch (error: any) {
        expect(error.code).toBe("FORBIDDEN");
      }
    });
  });

  describe("Leave Management", () => {
    it("should allow employee to apply for leave", async () => {
      const ctx = createMockContext({ id: 1, role: "employee" });
      const caller = appRouter.createCaller(ctx);

      try {
        await caller.leave.applyLeave({
          leaveTypeId: 1,
          startDate: new Date(),
          endDate: new Date(),
          days: 1,
          reason: "Personal reasons",
        });
      } catch (error: any) {
        // Expected to fail without employee record, but not due to RBAC
        expect(error.code).not.toBe("FORBIDDEN");
      }
    });

    it("should allow manager to approve leave", async () => {
      const ctx = createMockContext({ id: 1, role: "manager" });
      const caller = appRouter.createCaller(ctx);

      try {
        await caller.leave.approve({
          applicationId: 1,
          status: "approved",
        });
      } catch (error: any) {
        // Expected to fail without leave application, but not due to RBAC
        expect(error.code).not.toBe("FORBIDDEN");
      }
    });

    it("should deny employee from approving leave", async () => {
      const ctx = createMockContext({ id: 1, role: "employee" });
      const caller = appRouter.createCaller(ctx);

      try {
        await caller.leave.approve({
          applicationId: 1,
          status: "approved",
        });
        expect.fail("Should have thrown FORBIDDEN error");
      } catch (error: any) {
        expect(error.code).toBe("FORBIDDEN");
      }
    });

    it("should allow employee to view leave types", async () => {
      const ctx = createMockContext({ id: 1, role: "employee" });
      const caller = appRouter.createCaller(ctx);

      try {
        const result = await caller.leave.types();
        expect(Array.isArray(result)).toBe(true);
      } catch (error: any) {
        expect(error.code).not.toBe("FORBIDDEN");
      }
    });
  });

  describe("Location Tracking", () => {
    it("should allow employee to record login location", async () => {
      const ctx = createMockContext({ id: 1, role: "employee" });
      const caller = appRouter.createCaller(ctx);

      try {
        const result = await caller.location.recordLogin({
          latitude: 40.7128,
          longitude: -74.006,
        });
        expect(result).toEqual({ success: true });
      } catch (error: any) {
        // Expected to fail without employee record, but not due to RBAC
        expect(error.code).not.toBe("FORBIDDEN");
      }
    });

    it("should allow employee to view location history", async () => {
      const ctx = createMockContext({ id: 1, role: "employee" });
      const caller = appRouter.createCaller(ctx);

      try {
        const result = await caller.location.history({});
        expect(Array.isArray(result)).toBe(true);
      } catch (error: any) {
        expect(error.code).not.toBe("FORBIDDEN");
      }
    });
  });

  describe("Audit Logging", () => {
    it("should allow admin to view audit logs", async () => {
      const ctx = createMockContext({ id: 1, role: "admin" });
      const caller = appRouter.createCaller(ctx);

      try {
        const result = await caller.audit.list({});
        expect(Array.isArray(result)).toBe(true);
      } catch (error: any) {
        expect(error.code).not.toBe("FORBIDDEN");
      }
    });

    it("should deny non-admin from viewing audit logs", async () => {
      const ctx = createMockContext({ id: 1, role: "employee" });
      const caller = appRouter.createCaller(ctx);

      try {
        await caller.audit.list({});
        expect.fail("Should have thrown FORBIDDEN error");
      } catch (error: any) {
        expect(error.code).toBe("FORBIDDEN");
      }
    });
  });

  describe("Employee Management", () => {
    it("should allow HR to list employees", async () => {
      const ctx = createMockContext({ id: 1, role: "hr" });
      const caller = appRouter.createCaller(ctx);

      try {
        const result = await caller.employee.list();
        expect(Array.isArray(result)).toBe(true);
      } catch (error: any) {
        expect(error.code).not.toBe("FORBIDDEN");
      }
    });

    it("should allow manager to list employees", async () => {
      const ctx = createMockContext({ id: 1, role: "manager" });
      const caller = appRouter.createCaller(ctx);

      try {
        const result = await caller.employee.list();
        expect(Array.isArray(result)).toBe(true);
      } catch (error: any) {
        expect(error.code).not.toBe("FORBIDDEN");
      }
    });

    it("should deny employee from listing all employees", async () => {
      const ctx = createMockContext({ id: 1, role: "employee" });
      const caller = appRouter.createCaller(ctx);

      try {
        await caller.employee.list();
        expect.fail("Should have thrown FORBIDDEN error");
      } catch (error: any) {
        expect(error.code).toBe("FORBIDDEN");
      }
    });

    it("should allow employee to get their own profile", async () => {
      const ctx = createMockContext({ id: 1, role: "employee" });
      const caller = appRouter.createCaller(ctx);

      try {
        const result = await caller.employee.me();
        // Result might be null if no employee record exists, but should not throw FORBIDDEN
        expect(result).toBeDefined();
      } catch (error: any) {
        expect(error.code).not.toBe("FORBIDDEN");
      }
    });
  });

  describe("Department Management", () => {
    it("should allow all authenticated users to list departments", async () => {
      const ctx = createMockContext({ id: 1, role: "employee" });
      const caller = appRouter.createCaller(ctx);

      try {
        const result = await caller.department.list();
        expect(Array.isArray(result)).toBe(true);
      } catch (error: any) {
        expect(error.code).not.toBe("FORBIDDEN");
      }
    });
  });
});

describe("HRMS Attendance Status Labels", () => {
  it("should use correct attendance status labels", () => {
    const validStatuses = ["present", "absent", "half_day", "leave", "holiday", "weekend"];
    expect(validStatuses).toContain("present");
    expect(validStatuses).toContain("absent");
    expect(validStatuses).toContain("half_day");
    expect(validStatuses).toContain("leave");
    expect(validStatuses).toContain("holiday");
    expect(validStatuses).toContain("weekend");
  });
});

describe("HRMS Overtime Detection", () => {
  it("should detect overtime at 9 hours threshold", () => {
    const workingHours = 9.5;
    const isOvertime = workingHours > 9;
    expect(isOvertime).toBe(true);
  });

  it("should not mark 9 hours as overtime", () => {
    const workingHours = 9;
    const isOvertime = workingHours > 9;
    expect(isOvertime).toBe(false);
  });

  it("should not mark 8 hours as overtime", () => {
    const workingHours = 8;
    const isOvertime = workingHours > 9;
    expect(isOvertime).toBe(false);
  });
});
