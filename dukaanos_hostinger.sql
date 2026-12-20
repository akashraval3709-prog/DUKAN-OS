-- DukaanOS Hostinger MySQL / MariaDB Export
-- Charset: utf8mb4 (Supports Gujarati text + Emojis cleanly)

SET NAMES utf8mb4;
SET time_zone = '+00:00';
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS `shop_profiles` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `shop_name_gu` VARCHAR(160) NOT NULL,
  `shop_name_en` VARCHAR(160) NOT NULL,
  `owner_name` VARCHAR(120) NOT NULL,
  `phone` VARCHAR(32) NOT NULL,
  `address` VARCHAR(300) NOT NULL,
  `upi_id` VARCHAR(120) NOT NULL,
  `monthly_fixed_expense` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `logo_url` MEDIUMTEXT NULL,
  `tagline` VARCHAR(160) NULL,
  `gst_number` VARCHAR(32) NULL,
  `bill_prefix` VARCHAR(16) NULL DEFAULT 'BILL',
  `bill_theme_color` VARCHAR(16) NULL DEFAULT '#1E3940',
  `bill_footer_note` VARCHAR(300) NULL,
  `bill_terms` VARCHAR(300) NULL,
  `signature_label` VARCHAR(120) NULL,
  `show_watermark` INT NOT NULL DEFAULT 1,
  `show_powered_by` INT NOT NULL DEFAULT 0,
  `owner_username` VARCHAR(64) NULL DEFAULT 'admin',
  `owner_pin_hash` VARCHAR(255) NULL,
  `updated_at` DATETIME NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `auth_sessions` (
  `token_hash` VARCHAR(128) NOT NULL,
  `username` VARCHAR(64) NOT NULL,
  `created_at` DATETIME NULL,
  `expires_at` DATETIME NOT NULL,
  PRIMARY KEY (`token_hash`),
  KEY `ix_auth_sessions_expires_at` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `app_version_config` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `latest_version_code` INT NOT NULL DEFAULT 6,
  `min_supported_version_code` INT NOT NULL DEFAULT 6,
  `latest_version_name` VARCHAR(32) NOT NULL DEFAULT '2.4.0',
  `force_update` INT NOT NULL DEFAULT 1,
  `download_url` VARCHAR(500) NOT NULL,
  `release_notes` VARCHAR(500) NOT NULL,
  `updated_at` DATETIME NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `products` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `barcode` VARCHAR(64) NULL,
  `name_gu` VARCHAR(160) NOT NULL,
  `name_en` VARCHAR(160) NOT NULL,
  `category` VARCHAR(80) NOT NULL,
  `base_unit` VARCHAR(24) NOT NULL,
  `selling_price` DECIMAL(12,2) NOT NULL,
  `purchase_price` DECIMAL(12,2) NOT NULL,
  `stock_qty` DECIMAL(12,3) NOT NULL DEFAULT 0.000,
  `min_stock_alert` DECIMAL(12,3) NOT NULL DEFAULT 5.000,
  `emoji` VARCHAR(16) NOT NULL DEFAULT '🛒',
  `created_at` DATETIME NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_products_barcode` (`barcode`),
  KEY `ix_products_category` (`category`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `customers` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(120) NOT NULL,
  `phone` VARCHAR(32) NOT NULL,
  `customer_type` VARCHAR(24) NOT NULL DEFAULT 'new',
  `avatar_url` MEDIUMTEXT NULL,
  `udhar_balance` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `total_spent` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `visit_count` INT NOT NULL DEFAULT 1,
  `created_at` DATETIME NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_customers_phone` (`phone`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sales` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `bill_number` VARCHAR(40) NOT NULL,
  `customer_id` INT NULL,
  `customer_name` VARCHAR(120) NULL,
  `customer_phone` VARCHAR(32) NULL,
  `total_amount` DECIMAL(12,2) NOT NULL,
  `cost_total` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `payment_method` VARCHAR(24) NOT NULL,
  `payment_details` JSON NULL,
  `created_at` DATETIME NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_sales_bill_number` (`bill_number`),
  KEY `ix_sales_customer_id` (`customer_id`),
  KEY `ix_sales_created_at` (`created_at`),
  CONSTRAINT `fk_sales_customer` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `product_batches` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `product_id` INT NOT NULL,
  `batch_label` VARCHAR(64) NULL,
  `selling_price` DECIMAL(12,2) NOT NULL,
  `purchase_price` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `stock_qty` DECIMAL(12,3) NOT NULL DEFAULT 0.000,
  `expiry_date` VARCHAR(16) NULL,
  `created_at` DATETIME NULL,
  PRIMARY KEY (`id`),
  KEY `ix_product_batches_product_id` (`product_id`),
  KEY `ix_product_batches_created_at` (`created_at`),
  CONSTRAINT `fk_product_batches_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sale_items` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `sale_id` INT NOT NULL,
  `product_id` INT NULL,
  `batch_id` INT NULL,
  `product_name_gu` VARCHAR(160) NOT NULL,
  `product_name_en` VARCHAR(160) NOT NULL,
  `qty_input` DECIMAL(12,3) NOT NULL,
  `unit_input` VARCHAR(24) NOT NULL,
  `base_qty` DECIMAL(12,3) NOT NULL,
  `rate_per_base` DECIMAL(12,2) NOT NULL,
  `line_total` DECIMAL(12,2) NOT NULL,
  `line_cost` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (`id`),
  KEY `ix_sale_items_sale_id` (`sale_id`),
  CONSTRAINT `fk_sale_items_sale` FOREIGN KEY (`sale_id`) REFERENCES `sales` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_sale_items_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_sale_items_batch` FOREIGN KEY (`batch_id`) REFERENCES `product_batches` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `stock_movements` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `product_id` INT NOT NULL,
  `movement_type` VARCHAR(32) NOT NULL,
  `qty_delta` DECIMAL(12,3) NOT NULL,
  `unit_cost` DECIMAL(12,2) NULL,
  `note` VARCHAR(255) NULL,
  `created_at` DATETIME NULL,
  PRIMARY KEY (`id`),
  KEY `ix_stock_movements_product_id` (`product_id`),
  CONSTRAINT `fk_stock_movements_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `udhar_transactions` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `customer_id` INT NOT NULL,
  `sale_id` INT NULL,
  `tx_type` VARCHAR(24) NOT NULL,
  `amount` DECIMAL(12,2) NOT NULL,
  `note` VARCHAR(255) NULL,
  `created_at` DATETIME NULL,
  PRIMARY KEY (`id`),
  KEY `ix_udhar_customer_id` (`customer_id`),
  CONSTRAINT `fk_udhar_customer` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_udhar_sale` FOREIGN KEY (`sale_id`) REFERENCES `sales` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `customer_orders` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `order_number` VARCHAR(40) NOT NULL,
  `customer_id` INT NULL,
  `customer_name` VARCHAR(120) NOT NULL,
  `customer_phone` VARCHAR(32) NOT NULL,
  `customer_photo` MEDIUMTEXT NULL,
  `items` JSON NOT NULL,
  `total_amount` DECIMAL(12,2) NOT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'new',
  `pickup_note` VARCHAR(255) NULL,
  `stock_deducted` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_customer_orders_order_number` (`order_number`),
  KEY `ix_customer_orders_created_at` (`created_at`),
  CONSTRAINT `fk_orders_customer` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `shop_expenses` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `title` VARCHAR(160) NOT NULL,
  `category` VARCHAR(64) NOT NULL DEFAULT 'Other',
  `amount` DECIMAL(12,2) NOT NULL,
  `note` VARCHAR(255) NULL,
  `created_at` DATETIME NULL,
  PRIMARY KEY (`id`),
  KEY `ix_shop_expenses_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Data for `shop_profiles` (1 rows)
DELETE FROM `shop_profiles`;
INSERT INTO `shop_profiles` (`id`, `shop_name_gu`, `shop_name_en`, `owner_name`, `phone`, `address`, `upi_id`, `monthly_fixed_expense`, `updated_at`) VALUES (90002, 'પટેલ કિરાણા સ્ટોર', 'Patel Kirana Store', 'Akash Patel', '98795 11223', 'Shop 4, Shivam Complex, Nikol, Ahmedabad', 'patelkirana@okaxis', 0.00, '2026-12-20 05:47:28');

-- Data for `app_version_config` (1 rows)
DELETE FROM `app_version_config`;
INSERT INTO `app_version_config` (`id`, `latest_version_code`, `min_supported_version_code`, `latest_version_name`, `force_update`, `download_url`, `release_notes`, `updated_at`) VALUES (1, 6, 6, '2.4.0', 1, 'https://dukan-os.pages.dev/DukaanOS.apk', 'Direct customer WhatsApp chat without contact picker (+clipboard PNG), fixed number box layout, In-App Updater & Full Security Hardening.', '2026-12-19 17:35:22');

-- Data for `products` (36 rows)
DELETE FROM `products`;
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90037, 'બાસમતી ચોખા', 'Basmati Rice', 'Grains & Dal', 'kg', 95.00, 76.00, 80.000, 15.000, '🍚', '2026-12-20 05:47:22');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90038, 'કોલમ ચોખા', 'Kolam Rice', 'Grains & Dal', 'kg', 62.00, 50.00, 100.000, 20.000, '🍚', '2026-12-20 05:47:22');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90039, 'લોકવન ઘઉં', 'Lokwan Wheat', 'Grains & Dal', 'kg', 38.00, 30.00, 120.000, 25.000, '🌾', '2026-12-20 05:47:23');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90040, 'તુવેર દાળ', 'Toor Dal', 'Grains & Dal', 'kg', 150.00, 126.00, 45.000, 10.000, '🥣', '2026-12-20 05:47:23');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90041, 'મગ દાળ', 'Moong Dal', 'Grains & Dal', 'kg', 125.00, 102.00, 35.000, 8.000, '🟡', '2026-12-20 05:47:23');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90042, 'ચણા દાળ', 'Chana Dal', 'Grains & Dal', 'kg', 90.00, 74.00, 40.000, 10.000, '🫘', '2026-12-20 05:47:23');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90043, 'ચણાનો લોટ / બેસન', 'Besan Flour', 'Grains & Dal', 'kg', 92.00, 74.00, 30.000, 6.000, '🥖', '2026-12-20 05:47:23');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90044, 'પૌઆ', 'Thick Poha', 'Grains & Dal', 'kg', 56.00, 44.00, 25.000, 5.000, '🥣', '2026-12-20 05:47:23');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90045, 'રવો / સોજી', 'Suji / Rava', 'Grains & Dal', 'kg', 54.00, 42.00, 22.000, 5.000, '🌾', '2026-12-20 05:47:24');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90046, 'સીંગતેલ', 'Groundnut Oil', 'Oil & Ghee', 'litre', 185.00, 158.00, 50.000, 10.000, '🫗', '2026-12-20 05:47:24');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90047, 'કપાસિયા તેલ', 'Cottonseed Oil', 'Oil & Ghee', 'litre', 145.00, 124.00, 45.000, 10.000, '🫗', '2026-12-20 05:47:24');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90048, 'અમૂલ શુદ્ધ ઘી', 'Amul Pure Ghee', 'Oil & Ghee', 'litre', 640.00, 565.00, 18.000, 4.000, '🧈', '2026-12-20 05:47:24');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90049, 'ખાંડ', 'White Sugar', 'Spices & Staples', 'kg', 46.00, 39.00, 60.000, 12.000, '🧂', '2026-12-20 05:47:24');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90050, 'દેશી ગોળ', 'Desi Jaggery (Gol)', 'Spices & Staples', 'kg', 64.00, 50.00, 30.000, 8.000, '🟫', '2026-12-20 05:47:24');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90051, 'મીઠું', 'Tata Iodized Salt', 'Spices & Staples', 'packet', 28.00, 22.00, 45.000, 10.000, '🧂', '2026-12-20 05:47:25');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90052, 'હળદર પાવડર', 'Turmeric Powder', 'Spices & Staples', 'kg', 220.00, 175.00, 14.000, 4.000, '🧡', '2026-12-20 05:47:25');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90053, 'લાલ મરચું પાવડર', 'Red Chilli Powder', 'Spices & Staples', 'kg', 310.00, 250.00, 16.000, 4.000, '🌶️', '2026-12-20 05:47:25');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90054, 'ધાણાજીરું પાવડર', 'Dhana Jeera Powder', 'Spices & Staples', 'kg', 240.00, 190.00, 12.000, 3.000, '🌿', '2026-12-20 05:47:25');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90055, 'જીરું', 'Cumin Seeds (Jeera)', 'Spices & Staples', 'kg', 420.00, 345.00, 10.000, 3.000, '🌱', '2026-12-20 05:47:25');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90056, 'રાઈ', 'Mustard Seeds (Rai)', 'Spices & Staples', 'kg', 140.00, 112.00, 15.000, 4.000, '⚫', '2026-12-20 05:47:25');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90057, 'કાજુ', 'Whole Cashews (Kaju)', 'Dry Fruits', 'kg', 880.00, 740.00, 12.000, 3.000, '🥜', '2026-12-20 05:47:26');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90058, 'બદામ', 'California Almonds (Badam)', 'Dry Fruits', 'kg', 760.00, 640.00, 14.000, 3.000, '🌰', '2026-12-20 05:47:26');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90059, 'દ્રાક્ષ / કિસમિસ', 'Golden Raisins (Kismis)', 'Dry Fruits', 'kg', 360.00, 290.00, 10.000, 2.000, '🍇', '2026-12-20 05:47:26');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90060, 'પિસ્તા', 'Salted Pista', 'Dry Fruits', 'kg', 1180.00, 990.00, 6.000, 2.000, '🟢', '2026-12-20 05:47:26');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90061, 'અખરોટ', 'Walnut Kernels (Akhrot)', 'Dry Fruits', 'kg', 1250.00, 1040.00, 5.000, 2.000, '🧠', '2026-12-20 05:47:26');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90062, 'કાજુ કતરી', 'Kaju Katli', 'Sweets & Snacks', 'kg', 960.00, 780.00, 8.000, 2.000, '🍬', '2026-12-20 05:47:26');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90063, 'મોતીચૂર લાડુ', 'Motichoor Ladoo', 'Sweets & Snacks', 'kg', 420.00, 330.00, 10.000, 3.000, '🟠', '2026-12-20 05:47:26');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90064, 'સોનપાપડી', 'Haldiram Soan Papdi (500g)', 'Sweets & Snacks', 'packet', 145.00, 118.00, 24.000, 5.000, '🍮', '2026-12-20 05:47:27');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90065, 'ગુલાબ જાંબુ મિક્સ', 'Gits Gulab Jamun Mix', 'Sweets & Snacks', 'packet', 130.00, 104.00, 20.000, 5.000, '🍯', '2026-12-20 05:47:27');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90066, 'ડેરી મિલ્ક ચોકલેટ', 'Cadbury Dairy Milk', 'Sweets & Snacks', 'piece', 20.00, 16.00, 60.000, 12.000, '🍫', '2026-12-20 05:47:27');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90067, 'અમૂલ ગોલ્ડ દૂધ', 'Amul Gold Milk', 'Dairy & Daily', 'litre', 66.00, 61.00, 30.000, 8.000, '🥛', '2026-12-20 05:47:27');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90068, 'અમૂલ બટર', 'Amul Butter (100g)', 'Dairy & Daily', 'packet', 60.00, 52.00, 25.000, 6.000, '🧈', '2026-12-20 05:47:27');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90069, 'ચાની પત્તી', 'Wagh Bakri Assam Tea', 'Dairy & Daily', 'kg', 380.00, 310.00, 20.000, 5.000, '🍵', '2026-12-20 05:47:27');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90070, 'પારલે-જી બિસ્કિટ', 'Parle-G Family Pack', 'Dairy & Daily', 'packet', 30.00, 24.00, 50.000, 12.000, '🍪', '2026-12-20 05:47:28');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90071, 'લાઈફબોય સાબુ', 'Lifebuoy Bath Soap', 'Dairy & Daily', 'piece', 36.00, 29.00, 40.000, 10.000, '🧼', '2026-12-20 05:47:28');
INSERT INTO `products` (`id`, `name_gu`, `name_en`, `category`, `base_unit`, `selling_price`, `purchase_price`, `stock_qty`, `min_stock_alert`, `emoji`, `created_at`) VALUES (90072, 'કોલગેટ ટૂથપેસ્ટ', 'Colgate Strong Teeth', 'Dairy & Daily', 'piece', 95.00, 78.00, 25.000, 6.000, '🪥', '2026-12-20 05:47:28');

-- Table `customers`: 0 rows

-- Table `sales`: 0 rows

-- Table `sale_items`: 0 rows

-- Data for `stock_movements` (36 rows)
DELETE FROM `stock_movements`;
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420037, 90037, 'stock_in', 80.000, 76.00, 'Opening inventory setup', '2026-12-20 05:47:28');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420038, 90038, 'stock_in', 100.000, 50.00, 'Opening inventory setup', '2026-12-20 05:47:28');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420039, 90039, 'stock_in', 120.000, 30.00, 'Opening inventory setup', '2026-12-20 05:47:29');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420040, 90040, 'stock_in', 45.000, 126.00, 'Opening inventory setup', '2026-12-20 05:47:29');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420041, 90041, 'stock_in', 35.000, 102.00, 'Opening inventory setup', '2026-12-20 05:47:29');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420042, 90042, 'stock_in', 40.000, 74.00, 'Opening inventory setup', '2026-12-20 05:47:29');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420043, 90043, 'stock_in', 30.000, 74.00, 'Opening inventory setup', '2026-12-20 05:47:29');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420044, 90044, 'stock_in', 25.000, 44.00, 'Opening inventory setup', '2026-12-20 05:47:29');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420045, 90045, 'stock_in', 22.000, 42.00, 'Opening inventory setup', '2026-12-20 05:47:30');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420046, 90046, 'stock_in', 50.000, 158.00, 'Opening inventory setup', '2026-12-20 05:47:30');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420047, 90047, 'stock_in', 45.000, 124.00, 'Opening inventory setup', '2026-12-20 05:47:30');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420048, 90048, 'stock_in', 18.000, 565.00, 'Opening inventory setup', '2026-12-20 05:47:30');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420049, 90049, 'stock_in', 60.000, 39.00, 'Opening inventory setup', '2026-12-20 05:47:30');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420050, 90050, 'stock_in', 30.000, 50.00, 'Opening inventory setup', '2026-12-20 05:47:30');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420051, 90051, 'stock_in', 45.000, 22.00, 'Opening inventory setup', '2026-12-20 05:47:31');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420052, 90052, 'stock_in', 14.000, 175.00, 'Opening inventory setup', '2026-12-20 05:47:31');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420053, 90053, 'stock_in', 16.000, 250.00, 'Opening inventory setup', '2026-12-20 05:47:31');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420054, 90054, 'stock_in', 12.000, 190.00, 'Opening inventory setup', '2026-12-20 05:47:31');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420055, 90055, 'stock_in', 10.000, 345.00, 'Opening inventory setup', '2026-12-20 05:47:31');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420056, 90056, 'stock_in', 15.000, 112.00, 'Opening inventory setup', '2026-12-20 05:47:31');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420057, 90057, 'stock_in', 12.000, 740.00, 'Opening inventory setup', '2026-12-20 05:47:31');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420058, 90058, 'stock_in', 14.000, 640.00, 'Opening inventory setup', '2026-12-20 05:47:32');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420059, 90059, 'stock_in', 10.000, 290.00, 'Opening inventory setup', '2026-12-20 05:47:32');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420060, 90060, 'stock_in', 6.000, 990.00, 'Opening inventory setup', '2026-12-20 05:47:32');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420061, 90061, 'stock_in', 5.000, 1040.00, 'Opening inventory setup', '2026-12-20 05:47:32');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420062, 90062, 'stock_in', 8.000, 780.00, 'Opening inventory setup', '2026-12-20 05:47:32');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420063, 90063, 'stock_in', 10.000, 330.00, 'Opening inventory setup', '2026-12-20 05:47:32');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420064, 90064, 'stock_in', 24.000, 118.00, 'Opening inventory setup', '2026-12-20 05:47:33');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420065, 90065, 'stock_in', 20.000, 104.00, 'Opening inventory setup', '2026-12-20 05:47:33');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420066, 90066, 'stock_in', 60.000, 16.00, 'Opening inventory setup', '2026-12-20 05:47:33');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420067, 90067, 'stock_in', 30.000, 61.00, 'Opening inventory setup', '2026-12-20 05:47:33');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420068, 90068, 'stock_in', 25.000, 52.00, 'Opening inventory setup', '2026-12-20 05:47:33');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420069, 90069, 'stock_in', 20.000, 310.00, 'Opening inventory setup', '2026-12-20 05:47:33');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420070, 90070, 'stock_in', 50.000, 24.00, 'Opening inventory setup', '2026-12-20 05:47:34');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420071, 90071, 'stock_in', 40.000, 29.00, 'Opening inventory setup', '2026-12-20 05:47:34');
INSERT INTO `stock_movements` (`id`, `product_id`, `movement_type`, `qty_delta`, `unit_cost`, `note`, `created_at`) VALUES (420072, 90072, 'stock_in', 25.000, 78.00, 'Opening inventory setup', '2026-12-20 05:47:34');

-- Table `udhar_transactions`: 0 rows

-- Table `customer_orders`: 0 rows

-- Table `shop_expenses`: 0 rows

-- Seed opening product_batches (B1) for all products above
INSERT INTO `product_batches` (`product_id`, `batch_label`, `selling_price`, `purchase_price`, `stock_qty`, `created_at`)
SELECT `id`, 'B1', `selling_price`, `purchase_price`, `stock_qty`, UTC_TIMESTAMP()
FROM `products`
WHERE `stock_qty` > 0;

SET FOREIGN_KEY_CHECKS = 1;
