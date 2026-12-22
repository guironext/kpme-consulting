-- Bulletin Employer: base salary is hours worked times the hourly rate.
ALTER TYPE "PayslipType" ADD VALUE IF NOT EXISTS 'EMPLOYER';
