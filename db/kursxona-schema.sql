-- Kursxona ma'lumotlar bazasi (PostgreSQL)
-- Yaratilgan: 28/11/2026, 03:40:24
-- 29 jadval

BEGIN;

-- Filiallar
CREATE TABLE branches (
  id                 serial PRIMARY KEY,
  name               varchar(100) NOT NULL,
  address            text,
  phone              varchar(20),
  is_active          boolean DEFAULT true,
  created_at         timestamp DEFAULT now()
);

-- Rollar
CREATE TABLE roles (
  id                 serial PRIMARY KEY,
  name               varchar(50) NOT NULL UNIQUE,
  permissions        jsonb
);

-- Foydalanuvchilar
CREATE TABLE users (
  id                 serial PRIMARY KEY,
  role_id            int NOT NULL,
  branch_id          int,
  full_name          varchar(150) NOT NULL,
  phone              varchar(20) NOT NULL UNIQUE,
  password_hash      varchar(255) NOT NULL,
  is_active          boolean DEFAULT true,
  last_login_at      timestamp,
  created_at         timestamp DEFAULT now()
);

-- Xodimlar
CREATE TABLE employees (
  id                 serial PRIMARY KEY,
  user_id            int NOT NULL UNIQUE,
  branch_id          int NOT NULL,
  position           varchar(50) NOT NULL,
  specialty          varchar(100),
  hire_date          date NOT NULL,
  salary_type        varchar(10) NOT NULL CHECK (salary_type IN ('fixed', 'percent', 'hourly')),
  salary_amount      numeric(12,2) CHECK (salary_amount >= 0),
  salary_percent     numeric(5,2) CHECK (salary_percent >= 0 AND salary_percent <= 100),
  status             varchar(15) DEFAULT 'faol' CHECK (status IN ('faol', 'ta''tilda', 'ketgan')),
  CHECK (salary_type <> 'percent' OR salary_percent IS NOT NULL),
  CHECK (salary_type = 'percent' OR salary_amount IS NOT NULL)
);

-- Xonalar
CREATE TABLE rooms (
  id                 serial PRIMARY KEY,
  branch_id          int NOT NULL,
  name               varchar(50) NOT NULL,
  capacity           int NOT NULL CHECK (capacity >= 1 AND capacity <= 1000),
  is_active          boolean DEFAULT true
);

-- Kurs yo'nalishlari
CREATE TABLE course_categories (
  id                 serial PRIMARY KEY,
  name               varchar(100) NOT NULL UNIQUE,
  description        text
);

-- Kurslar
CREATE TABLE courses (
  id                 serial PRIMARY KEY,
  category_id        int NOT NULL,
  name               varchar(150) NOT NULL,
  level              varchar(30) CHECK (level IN ('boshlang''ich', 'o''rta', 'yuqori')),
  duration_months    smallint NOT NULL CHECK (duration_months >= 1 AND duration_months <= 60),
  lessons_per_week   smallint NOT NULL CHECK (lessons_per_week >= 1 AND lessons_per_week <= 7),
  lesson_minutes     smallint DEFAULT 90 NOT NULL CHECK (lesson_minutes >= 15 AND lesson_minutes <= 600),
  monthly_price      numeric(12,2) NOT NULL CHECK (monthly_price >= 0),
  description        text,
  is_active          boolean DEFAULT true
);

-- Guruhlar
CREATE TABLE groups (
  id                 serial PRIMARY KEY,
  course_id          int NOT NULL,
  branch_id          int NOT NULL,
  teacher_id         int NOT NULL,
  room_id            int,
  name               varchar(100) NOT NULL,
  start_date         date NOT NULL,
  end_date           date,
  max_students       smallint NOT NULL CHECK (max_students >= 1 AND max_students <= 500),
  monthly_price      numeric(12,2) NOT NULL CHECK (monthly_price >= 0),
  status             varchar(15) DEFAULT 'yangi' CHECK (status IN ('yangi', 'faol', 'tugagan', 'bekor')),
  created_at         timestamp DEFAULT now(),
  CHECK (end_date IS NULL OR end_date >= start_date)
);

-- Dars jadvali
CREATE TABLE group_schedules (
  id                 serial PRIMARY KEY,
  group_id           int NOT NULL,
  weekday            smallint NOT NULL CHECK (weekday >= 1 AND weekday <= 7),
  start_time         time NOT NULL,
  end_time           time NOT NULL,
  room_id            int,
  UNIQUE (group_id, weekday, start_time),
  CHECK (end_time > start_time)
);

-- Darslar
CREATE TABLE lessons (
  id                 serial PRIMARY KEY,
  group_id           int NOT NULL,
  teacher_id         int NOT NULL,
  room_id            int,
  lesson_date        date NOT NULL,
  start_time         time NOT NULL,
  topic              varchar(200),
  status             varchar(15) DEFAULT 'rejada' CHECK (status IN ('rejada', 'o''tildi', 'bekor')),
  created_at         timestamp DEFAULT now()
);

-- O'quvchilar
CREATE TABLE students (
  id                 serial PRIMARY KEY,
  user_id            int UNIQUE,
  branch_id          int NOT NULL,
  lead_id            int,
  full_name          varchar(150) NOT NULL,
  phone              varchar(20) NOT NULL,
  birth_date         date,
  gender             char(1) CHECK (gender IN ('M', 'F')),
  address            text,
  balance            numeric(12,2) DEFAULT 0,
  status             varchar(15) DEFAULT 'faol' CHECK (status IN ('faol', 'muzlatilgan', 'ketgan')),
  created_at         timestamp DEFAULT now()
);

-- Ota-onalar
CREATE TABLE parents (
  id                 serial PRIMARY KEY,
  full_name          varchar(150) NOT NULL,
  phone              varchar(20) NOT NULL,
  telegram_id        bigint
);

-- O'quvchi – ota-ona
CREATE TABLE student_parents (
  student_id         int,
  parent_id          int,
  relation           varchar(20),
  PRIMARY KEY (student_id, parent_id)
);

-- Guruhga yozilishlar
CREATE TABLE enrollments (
  id                 serial PRIMARY KEY,
  student_id         int NOT NULL,
  group_id           int NOT NULL,
  joined_at          date NOT NULL,
  left_at            date,
  discount_percent   numeric(5,2) DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 100),
  status             varchar(15) DEFAULT 'faol' CHECK (status IN ('sinov', 'faol', 'muzlatilgan', 'chiqqan', 'tugatgan')),
  leave_reason       text,
  UNIQUE (student_id, group_id),
  CHECK (left_at IS NULL OR left_at >= joined_at)
);

-- Davomat
CREATE TABLE attendance (
  id                 serial PRIMARY KEY,
  lesson_id          int NOT NULL,
  student_id         int NOT NULL,
  status             varchar(10) NOT NULL CHECK (status IN ('keldi', 'kelmadi', 'kechikdi', 'sababli')),
  note               varchar(200),
  marked_by          int,
  UNIQUE (lesson_id, student_id)
);

-- Uy vazifalari
CREATE TABLE homeworks (
  id                 serial PRIMARY KEY,
  lesson_id          int NOT NULL,
  title              varchar(200) NOT NULL,
  description        text,
  deadline           timestamp,
  max_score          smallint DEFAULT 10
);

-- Vazifa javoblari
CREATE TABLE homework_submissions (
  id                 serial PRIMARY KEY,
  homework_id        int NOT NULL,
  student_id         int NOT NULL,
  answer_text        text,
  file_url           varchar(255),
  submitted_at       timestamp DEFAULT now(),
  score              smallint CHECK (score >= 0),
  checked_by         int,
  checked_at         timestamp,
  UNIQUE (homework_id, student_id)
);

-- Imtihonlar
CREATE TABLE exams (
  id                 serial PRIMARY KEY,
  group_id           int NOT NULL,
  title              varchar(150) NOT NULL,
  exam_type          varchar(15) NOT NULL CHECK (exam_type IN ('oylik', 'oraliq', 'yakuniy')),
  exam_date          date NOT NULL,
  max_score          smallint NOT NULL CHECK (max_score >= 1),
  pass_score         smallint CHECK (pass_score >= 0),
  CHECK (pass_score IS NULL OR pass_score <= max_score)
);

-- Imtihon natijalari
CREATE TABLE exam_results (
  id                 serial PRIMARY KEY,
  exam_id            int NOT NULL,
  student_id         int NOT NULL,
  score              numeric(5,2) NOT NULL CHECK (score >= 0),
  comment            text,
  UNIQUE (exam_id, student_id)
);

-- Sertifikatlar
CREATE TABLE certificates (
  id                 serial PRIMARY KEY,
  student_id         int NOT NULL,
  group_id           int NOT NULL,
  certificate_no     varchar(30) NOT NULL UNIQUE,
  final_score        numeric(5,2) CHECK (final_score >= 0),
  issued_at          date NOT NULL,
  file_url           varchar(255)
);

-- Oylik hisoblar
CREATE TABLE invoices (
  id                 serial PRIMARY KEY,
  enrollment_id      int NOT NULL,
  period_month       date NOT NULL,
  amount             numeric(12,2) NOT NULL CHECK (amount >= 0),
  discount_amount    numeric(12,2) DEFAULT 0 CHECK (discount_amount >= 0),
  total_amount       numeric(12,2) NOT NULL CHECK (total_amount >= 0),
  due_date           date,
  status             varchar(15) DEFAULT 'to''lanmagan' CHECK (status IN ('to''lanmagan', 'qisman', 'to''langan')),
  UNIQUE (enrollment_id, period_month),
  CHECK (discount_amount <= amount),
  CHECK (total_amount = amount - discount_amount)
);

-- To'lovlar
CREATE TABLE payments (
  id                 serial PRIMARY KEY,
  student_id         int NOT NULL,
  invoice_id         int,
  branch_id          int NOT NULL,
  amount             numeric(12,2) NOT NULL CHECK (amount >= 0.01),
  method             varchar(15) NOT NULL CHECK (method IN ('naqd', 'karta', 'click', 'payme', 'o''tkazma')),
  paid_at            timestamp DEFAULT now() NOT NULL,
  received_by        int NOT NULL,
  comment            text
);

-- Ish haqi
CREATE TABLE salaries (
  id                 serial PRIMARY KEY,
  employee_id        int NOT NULL,
  period_month       date NOT NULL,
  base_amount        numeric(12,2) NOT NULL CHECK (base_amount >= 0),
  bonus              numeric(12,2) DEFAULT 0 CHECK (bonus >= 0),
  penalty            numeric(12,2) DEFAULT 0 CHECK (penalty >= 0),
  total_amount       numeric(12,2) NOT NULL,
  status             varchar(15) DEFAULT 'hisoblangan' CHECK (status IN ('hisoblangan', 'to''langan')),
  paid_at            timestamp,
  UNIQUE (employee_id, period_month),
  CHECK (total_amount = base_amount + bonus - penalty)
);

-- Xarajat turlari
CREATE TABLE expense_categories (
  id                 serial PRIMARY KEY,
  name               varchar(100) NOT NULL UNIQUE
);

-- Xarajatlar
CREATE TABLE expenses (
  id                 serial PRIMARY KEY,
  branch_id          int NOT NULL,
  category_id        int NOT NULL,
  amount             numeric(12,2) NOT NULL CHECK (amount >= 0.01),
  expense_date       date NOT NULL,
  description        text,
  created_by         int NOT NULL
);

-- Lidlar
CREATE TABLE leads (
  id                 serial PRIMARY KEY,
  branch_id          int,
  course_id          int,
  full_name          varchar(150) NOT NULL,
  phone              varchar(20) NOT NULL,
  source             varchar(20) CHECK (source IN ('instagram', 'telegram', 'tavsiya', 'banner', 'sayt')),
  status             varchar(20) DEFAULT 'yangi' CHECK (status IN ('yangi', 'bog''lanildi', 'sinov darsi', 'yozildi', 'rad etdi')),
  assigned_to        int,
  trial_group_id     int,
  created_at         timestamp DEFAULT now()
);

-- Lid bilan ishlash tarixi
CREATE TABLE lead_activities (
  id                 serial PRIMARY KEY,
  lead_id            int NOT NULL,
  user_id            int NOT NULL,
  activity_type      varchar(20) NOT NULL CHECK (activity_type IN ('qo''ng''iroq', 'sms', 'uchrashuv')),
  note               text,
  next_contact_at    timestamp,
  created_at         timestamp DEFAULT now()
);

-- Xabarnomalar
CREATE TABLE notifications (
  id                 serial PRIMARY KEY,
  user_id            int,
  student_id         int,
  parent_id          int,
  channel            varchar(10) NOT NULL CHECK (channel IN ('sms', 'telegram', 'push')),
  message            text NOT NULL,
  status             varchar(10) DEFAULT 'navbatda' CHECK (status IN ('navbatda', 'yuborildi', 'xato')),
  sent_at            timestamp
);

-- Amallar jurnali
CREATE TABLE audit_logs (
  id                 bigserial PRIMARY KEY,
  user_id            int,
  action             varchar(10) NOT NULL CHECK (action IN ('insert', 'update', 'delete')),
  table_name         varchar(50) NOT NULL,
  record_id          bigint NOT NULL,
  old_data           jsonb,
  new_data           jsonb,
  created_at         timestamp DEFAULT now()
);

-- Tashqi kalitlar
ALTER TABLE users ADD CONSTRAINT fk_users_role_id FOREIGN KEY (role_id) REFERENCES roles(id);
ALTER TABLE users ADD CONSTRAINT fk_users_branch_id FOREIGN KEY (branch_id) REFERENCES branches(id);
ALTER TABLE employees ADD CONSTRAINT fk_employees_user_id FOREIGN KEY (user_id) REFERENCES users(id);
ALTER TABLE employees ADD CONSTRAINT fk_employees_branch_id FOREIGN KEY (branch_id) REFERENCES branches(id);
ALTER TABLE rooms ADD CONSTRAINT fk_rooms_branch_id FOREIGN KEY (branch_id) REFERENCES branches(id);
ALTER TABLE courses ADD CONSTRAINT fk_courses_category_id FOREIGN KEY (category_id) REFERENCES course_categories(id);
ALTER TABLE groups ADD CONSTRAINT fk_groups_course_id FOREIGN KEY (course_id) REFERENCES courses(id);
ALTER TABLE groups ADD CONSTRAINT fk_groups_branch_id FOREIGN KEY (branch_id) REFERENCES branches(id);
ALTER TABLE groups ADD CONSTRAINT fk_groups_teacher_id FOREIGN KEY (teacher_id) REFERENCES employees(id);
ALTER TABLE groups ADD CONSTRAINT fk_groups_room_id FOREIGN KEY (room_id) REFERENCES rooms(id);
ALTER TABLE group_schedules ADD CONSTRAINT fk_group_schedules_group_id FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE;
ALTER TABLE group_schedules ADD CONSTRAINT fk_group_schedules_room_id FOREIGN KEY (room_id) REFERENCES rooms(id);
ALTER TABLE lessons ADD CONSTRAINT fk_lessons_group_id FOREIGN KEY (group_id) REFERENCES groups(id);
ALTER TABLE lessons ADD CONSTRAINT fk_lessons_teacher_id FOREIGN KEY (teacher_id) REFERENCES employees(id);
ALTER TABLE lessons ADD CONSTRAINT fk_lessons_room_id FOREIGN KEY (room_id) REFERENCES rooms(id);
ALTER TABLE students ADD CONSTRAINT fk_students_user_id FOREIGN KEY (user_id) REFERENCES users(id);
ALTER TABLE students ADD CONSTRAINT fk_students_branch_id FOREIGN KEY (branch_id) REFERENCES branches(id);
ALTER TABLE students ADD CONSTRAINT fk_students_lead_id FOREIGN KEY (lead_id) REFERENCES leads(id);
ALTER TABLE student_parents ADD CONSTRAINT fk_student_parents_student_id FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE;
ALTER TABLE student_parents ADD CONSTRAINT fk_student_parents_parent_id FOREIGN KEY (parent_id) REFERENCES parents(id) ON DELETE CASCADE;
ALTER TABLE enrollments ADD CONSTRAINT fk_enrollments_student_id FOREIGN KEY (student_id) REFERENCES students(id);
ALTER TABLE enrollments ADD CONSTRAINT fk_enrollments_group_id FOREIGN KEY (group_id) REFERENCES groups(id);
ALTER TABLE attendance ADD CONSTRAINT fk_attendance_lesson_id FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE CASCADE;
ALTER TABLE attendance ADD CONSTRAINT fk_attendance_student_id FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE;
ALTER TABLE attendance ADD CONSTRAINT fk_attendance_marked_by FOREIGN KEY (marked_by) REFERENCES users(id);
ALTER TABLE homeworks ADD CONSTRAINT fk_homeworks_lesson_id FOREIGN KEY (lesson_id) REFERENCES lessons(id);
ALTER TABLE homework_submissions ADD CONSTRAINT fk_homework_submissions_homework_id FOREIGN KEY (homework_id) REFERENCES homeworks(id) ON DELETE CASCADE;
ALTER TABLE homework_submissions ADD CONSTRAINT fk_homework_submissions_student_id FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE;
ALTER TABLE homework_submissions ADD CONSTRAINT fk_homework_submissions_checked_by FOREIGN KEY (checked_by) REFERENCES employees(id);
ALTER TABLE exams ADD CONSTRAINT fk_exams_group_id FOREIGN KEY (group_id) REFERENCES groups(id);
ALTER TABLE exam_results ADD CONSTRAINT fk_exam_results_exam_id FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE;
ALTER TABLE exam_results ADD CONSTRAINT fk_exam_results_student_id FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE;
ALTER TABLE certificates ADD CONSTRAINT fk_certificates_student_id FOREIGN KEY (student_id) REFERENCES students(id);
ALTER TABLE certificates ADD CONSTRAINT fk_certificates_group_id FOREIGN KEY (group_id) REFERENCES groups(id);
ALTER TABLE invoices ADD CONSTRAINT fk_invoices_enrollment_id FOREIGN KEY (enrollment_id) REFERENCES enrollments(id);
ALTER TABLE payments ADD CONSTRAINT fk_payments_student_id FOREIGN KEY (student_id) REFERENCES students(id);
ALTER TABLE payments ADD CONSTRAINT fk_payments_invoice_id FOREIGN KEY (invoice_id) REFERENCES invoices(id);
ALTER TABLE payments ADD CONSTRAINT fk_payments_branch_id FOREIGN KEY (branch_id) REFERENCES branches(id);
ALTER TABLE payments ADD CONSTRAINT fk_payments_received_by FOREIGN KEY (received_by) REFERENCES users(id);
ALTER TABLE salaries ADD CONSTRAINT fk_salaries_employee_id FOREIGN KEY (employee_id) REFERENCES employees(id);
ALTER TABLE expenses ADD CONSTRAINT fk_expenses_branch_id FOREIGN KEY (branch_id) REFERENCES branches(id);
ALTER TABLE expenses ADD CONSTRAINT fk_expenses_category_id FOREIGN KEY (category_id) REFERENCES expense_categories(id);
ALTER TABLE expenses ADD CONSTRAINT fk_expenses_created_by FOREIGN KEY (created_by) REFERENCES users(id);
ALTER TABLE leads ADD CONSTRAINT fk_leads_branch_id FOREIGN KEY (branch_id) REFERENCES branches(id);
ALTER TABLE leads ADD CONSTRAINT fk_leads_course_id FOREIGN KEY (course_id) REFERENCES courses(id);
ALTER TABLE leads ADD CONSTRAINT fk_leads_assigned_to FOREIGN KEY (assigned_to) REFERENCES users(id);
ALTER TABLE leads ADD CONSTRAINT fk_leads_trial_group_id FOREIGN KEY (trial_group_id) REFERENCES groups(id);
ALTER TABLE lead_activities ADD CONSTRAINT fk_lead_activities_lead_id FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE;
ALTER TABLE lead_activities ADD CONSTRAINT fk_lead_activities_user_id FOREIGN KEY (user_id) REFERENCES users(id);
ALTER TABLE notifications ADD CONSTRAINT fk_notifications_user_id FOREIGN KEY (user_id) REFERENCES users(id);
ALTER TABLE notifications ADD CONSTRAINT fk_notifications_student_id FOREIGN KEY (student_id) REFERENCES students(id);
ALTER TABLE notifications ADD CONSTRAINT fk_notifications_parent_id FOREIGN KEY (parent_id) REFERENCES parents(id);
ALTER TABLE audit_logs ADD CONSTRAINT fk_audit_logs_user_id FOREIGN KEY (user_id) REFERENCES users(id);

-- Indekslar
CREATE INDEX idx_users_role_id ON users(role_id);
CREATE INDEX idx_users_branch_id ON users(branch_id);
CREATE INDEX idx_employees_branch_id ON employees(branch_id);
CREATE INDEX idx_rooms_branch_id ON rooms(branch_id);
CREATE INDEX idx_courses_category_id ON courses(category_id);
CREATE INDEX idx_groups_course_id ON groups(course_id);
CREATE INDEX idx_groups_branch_id ON groups(branch_id);
CREATE INDEX idx_groups_teacher_id ON groups(teacher_id);
CREATE INDEX idx_groups_room_id ON groups(room_id);
CREATE INDEX idx_group_schedules_group_id ON group_schedules(group_id);
CREATE INDEX idx_group_schedules_room_id ON group_schedules(room_id);
CREATE INDEX idx_lessons_group_id ON lessons(group_id);
CREATE INDEX idx_lessons_teacher_id ON lessons(teacher_id);
CREATE INDEX idx_lessons_room_id ON lessons(room_id);
CREATE INDEX idx_students_branch_id ON students(branch_id);
CREATE INDEX idx_students_lead_id ON students(lead_id);
CREATE INDEX idx_enrollments_student_id ON enrollments(student_id);
CREATE INDEX idx_enrollments_group_id ON enrollments(group_id);
CREATE INDEX idx_attendance_lesson_id ON attendance(lesson_id);
CREATE INDEX idx_attendance_student_id ON attendance(student_id);
CREATE INDEX idx_attendance_marked_by ON attendance(marked_by);
CREATE INDEX idx_homeworks_lesson_id ON homeworks(lesson_id);
CREATE INDEX idx_homework_submissions_homework_id ON homework_submissions(homework_id);
CREATE INDEX idx_homework_submissions_student_id ON homework_submissions(student_id);
CREATE INDEX idx_homework_submissions_checked_by ON homework_submissions(checked_by);
CREATE INDEX idx_exams_group_id ON exams(group_id);
CREATE INDEX idx_exam_results_exam_id ON exam_results(exam_id);
CREATE INDEX idx_exam_results_student_id ON exam_results(student_id);
CREATE INDEX idx_certificates_student_id ON certificates(student_id);
CREATE INDEX idx_certificates_group_id ON certificates(group_id);
CREATE INDEX idx_invoices_enrollment_id ON invoices(enrollment_id);
CREATE INDEX idx_payments_student_id ON payments(student_id);
CREATE INDEX idx_payments_invoice_id ON payments(invoice_id);
CREATE INDEX idx_payments_branch_id ON payments(branch_id);
CREATE INDEX idx_payments_received_by ON payments(received_by);
CREATE INDEX idx_salaries_employee_id ON salaries(employee_id);
CREATE INDEX idx_expenses_branch_id ON expenses(branch_id);
CREATE INDEX idx_expenses_category_id ON expenses(category_id);
CREATE INDEX idx_expenses_created_by ON expenses(created_by);
CREATE INDEX idx_leads_branch_id ON leads(branch_id);
CREATE INDEX idx_leads_course_id ON leads(course_id);
CREATE INDEX idx_leads_assigned_to ON leads(assigned_to);
CREATE INDEX idx_leads_trial_group_id ON leads(trial_group_id);
CREATE INDEX idx_lead_activities_lead_id ON lead_activities(lead_id);
CREATE INDEX idx_lead_activities_user_id ON lead_activities(user_id);
CREATE INDEX idx_notifications_user_id ON notifications(user_id);
CREATE INDEX idx_notifications_student_id ON notifications(student_id);
CREATE INDEX idx_notifications_parent_id ON notifications(parent_id);
CREATE INDEX idx_audit_logs_user_id ON audit_logs(user_id);
CREATE INDEX idx_students_phone ON students(phone);
CREATE INDEX idx_leads_phone ON leads(phone);
CREATE INDEX idx_lessons_date ON lessons(lesson_date);
CREATE INDEX idx_payments_paid_at ON payments(paid_at);

COMMIT;
