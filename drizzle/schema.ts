import {
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  varchar,
  decimal,
  boolean,
  jsonb,
  serial,
} from "drizzle-orm/pg-core";

// Define PostgreSQL native Enums
export const roleEnum = pgEnum("role", ["user", "admin", "hr", "employee", "manager", "leadership"]);
export const statusEnum = pgEnum("status", ["active", "inactive", "on_leave", "terminated"]);
export const attendanceStatusEnum = pgEnum("attendance_status", ["present", "absent", "half_day", "leave", "holiday", "weekend"]);
export const accessTypeEnum = pgEnum("access_type", ["entry", "exit"]);
export const leaveStatusEnum = pgEnum("leave_status", ["pending", "approved", "rejected", "cancelled"]);
export const eventTypeEnum = pgEnum("event_type", ["login", "checkin", "checkout", "manual"]);
export const settingTypeEnum = pgEnum("setting_type", ["string", "number", "boolean", "json"]);
export const attendanceApprovalEnum = pgEnum("attendance_approval_status", ["pending_manager", "approved", "rejected"]);

/**
 * Core user table backing auth flow.
 * Extended with RBAC roles for the HRMS system.
 */
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: roleEnum("role").default("employee").notNull(),
  employeeId: varchar("employeeId", { length: 20 }).unique(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
  lastLocationLat: decimal("lastLocationLat", { precision: 10, scale: 8 }),
  lastLocationLng: decimal("lastLocationLng", { precision: 11, scale: 8 }),
  lastLocationTimestamp: timestamp("lastLocationTimestamp"),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/**
 * Employee profiles with onboarding details
 */
export const employees = pgTable("employees", {
  id: serial("id").primaryKey(),
  userId: integer("userId").notNull().references(() => users.id),
  employeeId: varchar("employeeId", { length: 20 }).notNull().unique(),
  firstName: varchar("firstName", { length: 100 }).notNull(),
  lastName: varchar("lastName", { length: 100 }).notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  phone: varchar("phone", { length: 20 }),
  department: varchar("department", { length: 100 }).notNull(),
  designation: varchar("designation", { length: 100 }).notNull(),
  joiningDate: timestamp("joiningDate").notNull(),
  reportingManagerId: integer("reportingManagerId"),
  status: statusEnum("status").default("active").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type Employee = typeof employees.$inferSelect;
export type InsertEmployee = typeof employees.$inferInsert;

/**
 * Departments for organizational structure
 */
export const departments = pgTable("departments", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull().unique(),
  description: text("description"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type Department = typeof departments.$inferSelect;
export type InsertDepartment = typeof departments.$inferInsert;

/**
 * Attendance records with check-in/check-out times
 */
export const attendanceRecords = pgTable("attendanceRecords", {
  id: serial("id").primaryKey(),
  employeeId: integer("employeeId").notNull().references(() => employees.id),
  date: timestamp("date").notNull(),
  checkInTime: timestamp("checkInTime"),
  checkOutTime: timestamp("checkOutTime"),
  status: attendanceStatusEnum("status").notNull(),
  workingHours: decimal("workingHours", { precision: 5, scale: 2 }),
  isOvertime: boolean("isOvertime").default(false),
  notes: text("notes"),
  /** Manager must approve checkout before record is visible to HR */
  managerApprovalStatus: attendanceApprovalEnum("managerApprovalStatus").default("approved").notNull(),
  managerNote: text("managerNote"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type AttendanceRecord = typeof attendanceRecords.$inferSelect;
export type InsertAttendanceRecord = typeof attendanceRecords.$inferInsert;

/**
 * Access control logs from biometric/RFID/card systems
 */
export const accessLogs = pgTable("accessLogs", {
  id: serial("id").primaryKey(),
  employeeId: integer("employeeId").references(() => employees.id),
  accessTime: timestamp("accessTime").notNull(),
  accessType: accessTypeEnum("accessType").notNull(),
  deviceId: varchar("deviceId", { length: 50 }),
  location: varchar("location", { length: 100 }),
  isDuplicate: boolean("isDuplicate").default(false),
  processedAt: timestamp("processedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type AccessLog = typeof accessLogs.$inferSelect;
export type InsertAccessLog = typeof accessLogs.$inferInsert;

/**
 * Audit trail for system actions
 */
export const auditLogs = pgTable("auditLogs", {
  id: serial("id").primaryKey(),
  userId: integer("userId").references(() => users.id),
  action: varchar("action", { length: 100 }).notNull(),
  entityType: varchar("entityType", { length: 50 }).notNull(),
  entityId: integer("entityId"),
  changes: jsonb("changes"),
  ipAddress: varchar("ipAddress", { length: 45 }),
  userAgent: text("userAgent"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type AuditLog = typeof auditLogs.$inferSelect;
export type InsertAuditLog = typeof auditLogs.$inferInsert;

/**
 * Leave types configuration
 */
export const leaveTypes = pgTable("leaveTypes", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 50 }).notNull().unique(),
  description: text("description"),
  defaultDaysPerYear: integer("defaultDaysPerYear").notNull(),
  isCarryOver: boolean("isCarryOver").default(false),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type LeaveType = typeof leaveTypes.$inferSelect;
export type InsertLeaveType = typeof leaveTypes.$inferInsert;

/**
 * Leave balance tracking per employee per leave type
 */
export const leaveBalances = pgTable("leaveBalances", {
  id: serial("id").primaryKey(),
  employeeId: integer("employeeId").notNull().references(() => employees.id),
  leaveTypeId: integer("leaveTypeId").notNull().references(() => leaveTypes.id),
  year: integer("year").notNull(),
  totalDays: decimal("totalDays", { precision: 5, scale: 2 }).notNull(),
  usedDays: decimal("usedDays", { precision: 5, scale: 2 }).default("0"),
  carriedOverDays: decimal("carriedOverDays", { precision: 5, scale: 2 }).default("0"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type LeaveBalance = typeof leaveBalances.$inferSelect;
export type InsertLeaveBalance = typeof leaveBalances.$inferInsert;

/**
 * Leave applications/requests
 */
export const leaveApplications = pgTable("leaveApplications", {
  id: serial("id").primaryKey(),
  employeeId: integer("employeeId").notNull().references(() => employees.id),
  leaveTypeId: integer("leaveTypeId").notNull().references(() => leaveTypes.id),
  startDate: timestamp("startDate").notNull(),
  endDate: timestamp("endDate").notNull(),
  days: decimal("days", { precision: 5, scale: 2 }).notNull(),
  reason: text("reason"),
  status: leaveStatusEnum("status").default("pending").notNull(),
  approvedBy: integer("approvedBy").references(() => users.id),
  approvalDate: timestamp("approvalDate"),
  rejectionReason: text("rejectionReason"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type LeaveApplication = typeof leaveApplications.$inferSelect;
export type InsertLeaveApplication = typeof leaveApplications.$inferInsert;

/**
 * Location history for employee tracking
 */
export const locationHistory = pgTable("locationHistory", {
  id: serial("id").primaryKey(),
  employeeId: integer("employeeId").notNull().references(() => employees.id),
  latitude: decimal("latitude", { precision: 10, scale: 8 }).notNull(),
  longitude: decimal("longitude", { precision: 11, scale: 8 }).notNull(),
  accuracy: decimal("accuracy", { precision: 8, scale: 2 }),
  eventType: eventTypeEnum("eventType").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type LocationHistory = typeof locationHistory.$inferSelect;
export type InsertLocationHistory = typeof locationHistory.$inferInsert;

/**
 * System configuration and settings
 */
export const systemSettings = pgTable("systemSettings", {
  id: serial("id").primaryKey(),
  key: varchar("key", { length: 100 }).notNull().unique(),
  value: text("value"),
  type: settingTypeEnum("type").default("string"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type SystemSetting = typeof systemSettings.$inferSelect;
export type InsertSystemSetting = typeof systemSettings.$inferInsert;
