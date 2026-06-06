# HRMS Attendance & Workforce Tracking System - TODO

## Phase 1: Database Schema & Design System
- [ ] Design editorial color palette and typography system
- [ ] Create database schema for employees, attendance, leave, access logs, audit trails
- [ ] Generate and apply initial database migration
- [ ] Set up design tokens in Tailwind CSS (Didone serif, cream background, geometric lines)
- [ ] Create reusable component library (editorial cards, refined tables, minimal forms)

## Phase 2: Authentication & RBAC
- [ ] Implement five-role RBAC system (HR, Employee, Manager, Admin, Leadership)
- [ ] Create role-based procedure guards (protectedProcedure variants)
- [ ] Build login/logout flow with role detection
- [ ] Implement role-scoped dashboard routing
- [ ] Create role permission matrix and access control utilities

## Phase 3: Employee Management
- [ ] Build employee profile creation form (name, email, department, designation, joining date, reporting manager)
- [ ] Implement automatic employee ID generation (format: EMP-XXXXX)
- [ ] Create employee onboarding workflow
- [ ] Build employee directory/list view (filterable by department, designation)
- [ ] Implement employee profile edit and view pages
- [ ] Create department management interface (Admin only)

## Phase 4: Attendance Tracking
- [ ] Build check-in/check-out UI with timestamp capture
- [ ] Implement attendance status classification logic (Present, Absent, Half-Day, Leave, Holiday, Weekend)
- [ ] Create working hours calculation (Last Exit - First Entry)
- [ ] Build daily attendance view for employees
- [ ] Build attendance management interface for HR/Managers
- [ ] Implement manual attendance adjustment (HR only)

## Phase 5: Access Control Integration
- [ ] Create mock access log data structure (simulating biometric/RFID/card system)
- [ ] Implement 5-minute sync job for pulling access logs
- [ ] Build employee-to-access-log matching logic
- [ ] Implement duplicate swipe detection and handling
- [ ] Create comprehensive audit log table and viewer
- [ ] Build access log dashboard (Admin/HR only)

## Phase 6: Leave Management
- [ ] Create leave types configuration (Casual, Sick, Earned, WFH, Loss of Pay)
- [ ] Build leave balance tracking per employee
- [ ] Implement leave application form (employee view)
- [ ] Build leave approval workflow (manager/HR view)
- [ ] Create leave balance view for employees
- [ ] Implement leave cancellation functionality
- [ ] Build leave reports for HR
- [ ] Create leave type configuration interface (HR only)

## Phase 7: Overtime Tracking
- [ ] Implement overtime calculation (Hours > 9 = overtime)
- [ ] Build overtime status indicator in attendance records
- [ ] Create overtime report view (HR/Manager/Leadership)
- [ ] Build overtime trends visualization
- [ ] Implement overtime alerts for excessive hours

## Phase 8: Workforce Utilization Analytics Dashboard
- [ ] Build Top 10 Longest Working Employees widget
- [ ] Build Lowest Office Presence Employees widget
- [ ] Build Average Hours by Department widget
- [ ] Build Attendance Trends chart (daily/weekly/monthly)
- [ ] Build Monthly Leave Summary widget
- [ ] Create dashboard layout with editorial aesthetic
- [ ] Implement role-based dashboard filtering

## Phase 9: Reports Module
- [ ] Build Daily Attendance Report (Present, Absent, Late Arrivals)
- [ ] Build Overtime Report (Employee, Department, Hours Worked)
- [ ] Build Leave Report (Balance, Taken, Pending)
- [ ] Build Workforce Report (Average Hours, Most/Least Active)
- [ ] Implement report filtering and export functionality
- [ ] Create report scheduling interface (HR only)

## Phase 10: Location Permission & Local Storage
- [ ] Implement location permission request on login
- [ ] Implement location permission request on check-in
- [ ] Store location data in database (latitude, longitude, timestamp)
- [ ] Implement local storage for session state (user, preferences, offline data)
- [ ] Create location history view (employee/manager view)
- [ ] Implement location privacy settings

## Phase 11: Editorial Design & UI Polish
- [ ] Apply Didone serif typography to all headings
- [ ] Implement cream background with high-contrast text
- [ ] Add fine geometric lines and structural elements
- [ ] Create asymmetrical balance in layouts
- [ ] Implement generous negative space throughout
- [ ] Add micro-interactions and refined animations
- [ ] Ensure responsive design across all breakpoints
- [ ] Conduct accessibility audit and fixes

## Phase 12: Testing & Deployment
- [ ] Write vitest unit tests for critical functions
- [ ] Test all role-based access controls
- [ ] Test attendance calculation logic
- [ ] Test leave approval workflow
- [ ] Test 5-minute sync job
- [ ] Perform end-to-end testing across all roles
- [ ] Create checkpoint and prepare for deployment
