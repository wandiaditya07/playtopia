-- Opsional untuk DBA: Migrasi kolom fisik deleted_at (ERP Soft Delete)
-- Catatan: Backend sudah otomatis menangani deleted_at lewat helper softDelete.js
-- meski user DB tidak memiliki hak ALTER TABLE. Jalankan script ini dengan user root/DBA
-- apabila ingin menambahkan kolom fisik deleted_at langsung di setiap tabel master.

ALTER TABLE business_units ADD COLUMN deleted_at DATETIME(3) NULL AFTER is_active;
ALTER TABLE products ADD COLUMN deleted_at DATETIME(3) NULL AFTER is_active;
ALTER TABLE users ADD COLUMN deleted_at DATETIME(3) NULL AFTER is_active;
ALTER TABLE roles ADD COLUMN deleted_at DATETIME(3) NULL AFTER is_active;
ALTER TABLE menus ADD COLUMN deleted_at DATETIME(3) NULL AFTER is_active;
ALTER TABLE outlets ADD COLUMN deleted_at DATETIME(3) NULL AFTER is_active;
ALTER TABLE gates ADD COLUMN deleted_at DATETIME(3) NULL AFTER is_active;
ALTER TABLE vouchers ADD COLUMN deleted_at DATETIME(3) NULL AFTER is_active;
ALTER TABLE members ADD COLUMN deleted_at DATETIME(3) NULL AFTER status;
ALTER TABLE membership_plans ADD COLUMN deleted_at DATETIME(3) NULL AFTER is_active;
ALTER TABLE bookings ADD COLUMN deleted_at DATETIME(3) NULL AFTER status;
