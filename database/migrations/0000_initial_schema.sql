CREATE TABLE `cart_items` (
	`cart_id` text NOT NULL,
	`product_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`cart_id`, `product_id`),
	FOREIGN KEY (`cart_id`) REFERENCES `carts`(`id`) ON UPDATE restrict ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "ck_cart_items_cart_id" CHECK((
    typeof("cart_items"."cart_id") = 'text'
    AND instr("cart_items"."cart_id", char(0)) = 0
    AND length("cart_items"."cart_id") BETWEEN 1 AND 128
    AND "cart_items"."cart_id" NOT GLOB '*[^a-zA-Z0-9_-]*'
  )),
	CONSTRAINT "ck_cart_items_product_id" CHECK((
    typeof("cart_items"."product_id") = 'text'
    AND instr("cart_items"."product_id", char(0)) = 0
    AND length("cart_items"."product_id") BETWEEN 1 AND 128
    AND "cart_items"."product_id" NOT GLOB '*[^a-zA-Z0-9_-]*'
  )),
	CONSTRAINT "ck_cart_items_quantity" CHECK((
    typeof("cart_items"."quantity") = 'integer'
    AND "cart_items"."quantity" >= 1
    AND "cart_items"."quantity" <= 100
  )),
	CONSTRAINT "ck_cart_items_updated_at" CHECK((
    typeof("cart_items"."updated_at") = 'integer'
    AND "cart_items"."updated_at" >= 0
    AND "cart_items"."updated_at" <= 8640000000000000
  ))
);
--> statement-breakpoint
CREATE INDEX `idx_cart_items_product_id` ON `cart_items` (`product_id`);--> statement-breakpoint
CREATE TABLE `carts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`guest_token_hash` text,
	`guest_expires_at` integer,
	`version` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "ck_carts_id" CHECK((
    typeof("carts"."id") = 'text'
    AND instr("carts"."id", char(0)) = 0
    AND length("carts"."id") BETWEEN 1 AND 128
    AND "carts"."id" NOT GLOB '*[^a-zA-Z0-9_-]*'
  )),
	CONSTRAINT "ck_carts_user_id" CHECK(("carts"."user_id" IS NULL OR ((
    typeof("carts"."user_id") = 'text'
    AND instr("carts"."user_id", char(0)) = 0
    AND length("carts"."user_id") BETWEEN 1 AND 128
    AND "carts"."user_id" NOT GLOB '*[^a-zA-Z0-9_-]*'
  )))),
	CONSTRAINT "ck_carts_guest_token_hash" CHECK(("carts"."guest_token_hash" IS NULL OR ((
    typeof("carts"."guest_token_hash") = 'text'
    AND instr("carts"."guest_token_hash", char(0)) = 0
    AND length("carts"."guest_token_hash") = 64
    AND "carts"."guest_token_hash" NOT GLOB '*[^0-9a-f]*'
  )))),
	CONSTRAINT "ck_carts_guest_expires_at" CHECK(("carts"."guest_expires_at" IS NULL OR ((
    typeof("carts"."guest_expires_at") = 'integer'
    AND "carts"."guest_expires_at" >= 0
    AND "carts"."guest_expires_at" <= 8640000000000000
  )))),
	CONSTRAINT "ck_carts_version" CHECK((
    typeof("carts"."version") = 'integer'
    AND "carts"."version" >= 0
    AND "carts"."version" <= 9007199254740991
  )),
	CONSTRAINT "ck_carts_created_at" CHECK((
    typeof("carts"."created_at") = 'integer'
    AND "carts"."created_at" >= 0
    AND "carts"."created_at" <= 8640000000000000
  )),
	CONSTRAINT "ck_carts_updated_at" CHECK((
    typeof("carts"."updated_at") = 'integer'
    AND "carts"."updated_at" >= 0
    AND "carts"."updated_at" <= 8640000000000000
  )),
	CONSTRAINT "ck_carts_ownership" CHECK((
        (
          "carts"."user_id" IS NOT NULL
          AND "carts"."guest_token_hash" IS NULL
          AND "carts"."guest_expires_at" IS NULL
        )
        OR
        (
          "carts"."user_id" IS NULL
          AND "carts"."guest_token_hash" IS NOT NULL
          AND "carts"."guest_expires_at" IS NOT NULL
        )
      )),
	CONSTRAINT "ck_carts_update_chronology" CHECK(("carts"."updated_at" >= "carts"."created_at")),
	CONSTRAINT "ck_carts_guest_expiration" CHECK((
        "carts"."guest_expires_at" IS NULL
        OR ("carts"."guest_expires_at" > "carts"."created_at")
      ))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_carts_user_id` ON `carts` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_carts_guest_token_hash` ON `carts` (`guest_token_hash`);--> statement-breakpoint
CREATE TABLE `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`archived_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "ck_categories_id" CHECK((
    typeof("categories"."id") = 'text'
    AND instr("categories"."id", char(0)) = 0
    AND length("categories"."id") BETWEEN 1 AND 128
    AND "categories"."id" NOT GLOB '*[^a-zA-Z0-9_-]*'
  )),
	CONSTRAINT "ck_categories_name" CHECK((
    ((
    typeof("categories"."name") = 'text'
    AND instr("categories"."name", char(0)) = 0
    AND length(trim("categories"."name")) > 0
  ))
    AND length("categories"."name") BETWEEN 1 AND 160
  )),
	CONSTRAINT "ck_categories_name_key" CHECK((
        ((
    typeof("categories"."name_key") = 'text'
    AND instr("categories"."name_key", char(0)) = 0
    AND length(trim("categories"."name_key")) > 0
  ))
        AND "categories"."name_key" = trim("categories"."name_key")
        AND "categories"."name_key" <> 'all'
      )),
	CONSTRAINT "ck_categories_archived_at" CHECK(("categories"."archived_at" IS NULL OR ((
    typeof("categories"."archived_at") = 'integer'
    AND "categories"."archived_at" >= 0
    AND "categories"."archived_at" <= 8640000000000000
  )))),
	CONSTRAINT "ck_categories_created_at" CHECK((
    typeof("categories"."created_at") = 'integer'
    AND "categories"."created_at" >= 0
    AND "categories"."created_at" <= 8640000000000000
  )),
	CONSTRAINT "ck_categories_updated_at" CHECK((
    typeof("categories"."updated_at") = 'integer'
    AND "categories"."updated_at" >= 0
    AND "categories"."updated_at" <= 8640000000000000
  )),
	CONSTRAINT "ck_categories_update_chronology" CHECK(("categories"."updated_at" >= "categories"."created_at")),
	CONSTRAINT "ck_categories_archive_chronology" CHECK((
        "categories"."archived_at" IS NULL
        OR (
          "categories"."archived_at" >= "categories"."created_at"
          AND "categories"."archived_at" <= "categories"."updated_at"
        )
      ))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_categories_name_key` ON `categories` (`name_key`);--> statement-breakpoint
CREATE TABLE `order_items` (
	`order_id` text NOT NULL,
	`product_id` text NOT NULL,
	`product_name_snapshot` text NOT NULL,
	`category_name_snapshot` text NOT NULL,
	`quantity` integer NOT NULL,
	`unit_price_minor` integer NOT NULL,
	`line_total_minor` integer NOT NULL,
	PRIMARY KEY(`order_id`, `product_id`),
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE restrict ON DELETE restrict,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "ck_order_items_order_id" CHECK((
    typeof("order_items"."order_id") = 'text'
    AND instr("order_items"."order_id", char(0)) = 0
    AND length("order_items"."order_id") BETWEEN 1 AND 128
    AND "order_items"."order_id" NOT GLOB '*[^a-zA-Z0-9_-]*'
  )),
	CONSTRAINT "ck_order_items_product_id" CHECK((
    typeof("order_items"."product_id") = 'text'
    AND instr("order_items"."product_id", char(0)) = 0
    AND length("order_items"."product_id") BETWEEN 1 AND 128
    AND "order_items"."product_id" NOT GLOB '*[^a-zA-Z0-9_-]*'
  )),
	CONSTRAINT "ck_order_items_product_name_snapshot" CHECK((
    ((
    typeof("order_items"."product_name_snapshot") = 'text'
    AND instr("order_items"."product_name_snapshot", char(0)) = 0
    AND length(trim("order_items"."product_name_snapshot")) > 0
  ))
    AND length("order_items"."product_name_snapshot") BETWEEN 1 AND 160
  )),
	CONSTRAINT "ck_order_items_category_name_snapshot" CHECK((
    ((
    typeof("order_items"."category_name_snapshot") = 'text'
    AND instr("order_items"."category_name_snapshot", char(0)) = 0
    AND length(trim("order_items"."category_name_snapshot")) > 0
  ))
    AND length("order_items"."category_name_snapshot") BETWEEN 1 AND 160
  )),
	CONSTRAINT "ck_order_items_quantity" CHECK((
    typeof("order_items"."quantity") = 'integer'
    AND "order_items"."quantity" >= 1
    AND "order_items"."quantity" <= 100
  )),
	CONSTRAINT "ck_order_items_unit_price_minor" CHECK((
    typeof("order_items"."unit_price_minor") = 'integer'
    AND "order_items"."unit_price_minor" >= 1
    AND "order_items"."unit_price_minor" <= 9007199254740991
  )),
	CONSTRAINT "ck_order_items_line_total_minor" CHECK((
    typeof("order_items"."line_total_minor") = 'integer'
    AND "order_items"."line_total_minor" >= 1
    AND "order_items"."line_total_minor" <= 9007199254740991
  )),
	CONSTRAINT "ck_order_items_line_total_calculation" CHECK((
        "order_items"."line_total_minor" =
        "order_items"."quantity" * "order_items"."unit_price_minor"
      ))
);
--> statement-breakpoint
CREATE INDEX `idx_order_items_product_id_order_id` ON `order_items` (`product_id`,`order_id`);--> statement-breakpoint
CREATE TABLE `orders` (
	`id` text PRIMARY KEY NOT NULL,
	`order_number` text NOT NULL,
	`user_id` text,
	`status` text NOT NULL,
	`checkout_key` text NOT NULL,
	`checkout_subject_hash` text NOT NULL,
	`checkout_request_hash` text NOT NULL,
	`checkout_cart_id_snapshot` text NOT NULL,
	`checkout_cart_version` integer NOT NULL,
	`customer_first_name` text NOT NULL,
	`customer_last_name` text NOT NULL,
	`customer_email` text NOT NULL,
	`customer_phone` text NOT NULL,
	`shipping_address_line` text NOT NULL,
	`shipping_city` text NOT NULL,
	`shipping_state` text NOT NULL,
	`shipping_postal_code` text NOT NULL,
	`currency` text NOT NULL,
	`subtotal_minor` integer NOT NULL,
	`tax_rate_bps` integer NOT NULL,
	`tax_minor` integer NOT NULL,
	`shipping_minor` integer NOT NULL,
	`total_minor` integer NOT NULL,
	`guest_access_expires_at` integer,
	`created_at` integer NOT NULL,
	`completed_at` integer,
	`completed_by_user_id` text,
	`cancelled_at` integer,
	`cancelled_by_user_id` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE restrict ON DELETE restrict,
	FOREIGN KEY (`completed_by_user_id`) REFERENCES `users`(`id`) ON UPDATE restrict ON DELETE restrict,
	FOREIGN KEY (`cancelled_by_user_id`) REFERENCES `users`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "ck_orders_id" CHECK((
    typeof("orders"."id") = 'text'
    AND instr("orders"."id", char(0)) = 0
    AND length("orders"."id") BETWEEN 1 AND 128
    AND "orders"."id" NOT GLOB '*[^a-zA-Z0-9_-]*'
  )),
	CONSTRAINT "ck_orders_order_number" CHECK((
    typeof("orders"."order_number") = 'text'
    AND instr("orders"."order_number", char(0)) = 0
    AND length(trim("orders"."order_number")) > 0
  )),
	CONSTRAINT "ck_orders_user_id" CHECK(("orders"."user_id" IS NULL OR ((
    typeof("orders"."user_id") = 'text'
    AND instr("orders"."user_id", char(0)) = 0
    AND length("orders"."user_id") BETWEEN 1 AND 128
    AND "orders"."user_id" NOT GLOB '*[^a-zA-Z0-9_-]*'
  )))),
	CONSTRAINT "ck_orders_status" CHECK((
        typeof("orders"."status") = 'text'
        AND "orders"."status" IN ('CONFIRMED', 'PAYMENT_FAILED', 'COMPLETED', 'CANCELLED')
      )),
	CONSTRAINT "ck_orders_checkout_key" CHECK((
        typeof("orders"."checkout_key") = 'text'
        AND instr("orders"."checkout_key", char(0)) = 0
        AND length("orders"."checkout_key") = 36
        AND substr("orders"."checkout_key", 9, 1) = '-'
        AND substr("orders"."checkout_key", 14, 1) = '-'
        AND substr("orders"."checkout_key", 19, 1) = '-'
        AND substr("orders"."checkout_key", 24, 1) = '-'
        AND length(replace("orders"."checkout_key", '-', '')) = 32
        AND replace("orders"."checkout_key", '-', '') NOT GLOB '*[^0-9a-f]*'
      )),
	CONSTRAINT "ck_orders_checkout_subject_hash" CHECK((
    typeof("orders"."checkout_subject_hash") = 'text'
    AND instr("orders"."checkout_subject_hash", char(0)) = 0
    AND length("orders"."checkout_subject_hash") = 64
    AND "orders"."checkout_subject_hash" NOT GLOB '*[^0-9a-f]*'
  )),
	CONSTRAINT "ck_orders_checkout_request_hash" CHECK((
    typeof("orders"."checkout_request_hash") = 'text'
    AND instr("orders"."checkout_request_hash", char(0)) = 0
    AND length("orders"."checkout_request_hash") = 64
    AND "orders"."checkout_request_hash" NOT GLOB '*[^0-9a-f]*'
  )),
	CONSTRAINT "ck_orders_checkout_cart_id_snapshot" CHECK((
    typeof("orders"."checkout_cart_id_snapshot") = 'text'
    AND instr("orders"."checkout_cart_id_snapshot", char(0)) = 0
    AND length("orders"."checkout_cart_id_snapshot") BETWEEN 1 AND 128
    AND "orders"."checkout_cart_id_snapshot" NOT GLOB '*[^a-zA-Z0-9_-]*'
  )),
	CONSTRAINT "ck_orders_checkout_cart_version" CHECK((
    typeof("orders"."checkout_cart_version") = 'integer'
    AND "orders"."checkout_cart_version" >= 0
    AND "orders"."checkout_cart_version" <= 9007199254740991
  )),
	CONSTRAINT "ck_orders_customer_first_name" CHECK((
    ((
    typeof("orders"."customer_first_name") = 'text'
    AND instr("orders"."customer_first_name", char(0)) = 0
    AND length(trim("orders"."customer_first_name")) > 0
  ))
    AND length("orders"."customer_first_name") BETWEEN 1 AND 80
  )),
	CONSTRAINT "ck_orders_customer_last_name" CHECK((
    ((
    typeof("orders"."customer_last_name") = 'text'
    AND instr("orders"."customer_last_name", char(0)) = 0
    AND length(trim("orders"."customer_last_name")) > 0
  ))
    AND length("orders"."customer_last_name") BETWEEN 1 AND 80
  )),
	CONSTRAINT "ck_orders_customer_email" CHECK((
        ((
    ((
    typeof("orders"."customer_email") = 'text'
    AND instr("orders"."customer_email", char(0)) = 0
    AND length(trim("orders"."customer_email")) > 0
  ))
    AND length("orders"."customer_email") BETWEEN 1 AND 254
  ))
        AND "orders"."customer_email" = trim("orders"."customer_email")
        AND "orders"."customer_email" = lower("orders"."customer_email")
      )),
	CONSTRAINT "ck_orders_customer_phone" CHECK((
        typeof("orders"."customer_phone") = 'text'
        AND instr("orders"."customer_phone", char(0)) = 0
        AND length("orders"."customer_phone") = 10
        AND "orders"."customer_phone" NOT GLOB '*[^0-9]*'
      )),
	CONSTRAINT "ck_orders_shipping_address_line" CHECK((
    ((
    typeof("orders"."shipping_address_line") = 'text'
    AND instr("orders"."shipping_address_line", char(0)) = 0
    AND length(trim("orders"."shipping_address_line")) > 0
  ))
    AND length("orders"."shipping_address_line") BETWEEN 1 AND 200
  )),
	CONSTRAINT "ck_orders_shipping_city" CHECK((
    ((
    typeof("orders"."shipping_city") = 'text'
    AND instr("orders"."shipping_city", char(0)) = 0
    AND length(trim("orders"."shipping_city")) > 0
  ))
    AND length("orders"."shipping_city") BETWEEN 1 AND 100
  )),
	CONSTRAINT "ck_orders_shipping_state" CHECK((
    ((
    typeof("orders"."shipping_state") = 'text'
    AND instr("orders"."shipping_state", char(0)) = 0
    AND length(trim("orders"."shipping_state")) > 0
  ))
    AND length("orders"."shipping_state") BETWEEN 1 AND 100
  )),
	CONSTRAINT "ck_orders_shipping_postal_code" CHECK((
        typeof("orders"."shipping_postal_code") = 'text'
        AND instr("orders"."shipping_postal_code", char(0)) = 0
        AND length("orders"."shipping_postal_code") = 5
        AND "orders"."shipping_postal_code" NOT GLOB '*[^0-9]*'
      )),
	CONSTRAINT "ck_orders_currency" CHECK((
        typeof("orders"."currency") = 'text'
        AND "orders"."currency" = 'USD'
      )),
	CONSTRAINT "ck_orders_subtotal_minor" CHECK((
    typeof("orders"."subtotal_minor") = 'integer'
    AND "orders"."subtotal_minor" >= 1
    AND "orders"."subtotal_minor" <= 9007199254740991
  )),
	CONSTRAINT "ck_orders_tax_rate_bps" CHECK((
    typeof("orders"."tax_rate_bps") = 'integer'
    AND "orders"."tax_rate_bps" >= 1000
    AND "orders"."tax_rate_bps" <= 1000
  )),
	CONSTRAINT "ck_orders_tax_minor" CHECK((
    typeof("orders"."tax_minor") = 'integer'
    AND "orders"."tax_minor" >= 0
    AND "orders"."tax_minor" <= 9007199254740991
  )),
	CONSTRAINT "ck_orders_shipping_minor" CHECK((
    typeof("orders"."shipping_minor") = 'integer'
    AND "orders"."shipping_minor" >= 0
    AND "orders"."shipping_minor" <= 0
  )),
	CONSTRAINT "ck_orders_total_minor" CHECK((
    typeof("orders"."total_minor") = 'integer'
    AND "orders"."total_minor" >= 1
    AND "orders"."total_minor" <= 9007199254740991
  )),
	CONSTRAINT "ck_orders_guest_access_expires_at" CHECK(("orders"."guest_access_expires_at" IS NULL OR ((
    typeof("orders"."guest_access_expires_at") = 'integer'
    AND "orders"."guest_access_expires_at" >= 0
    AND "orders"."guest_access_expires_at" <= 8640000000000000
  )))),
	CONSTRAINT "ck_orders_created_at" CHECK((
    typeof("orders"."created_at") = 'integer'
    AND "orders"."created_at" >= 0
    AND "orders"."created_at" <= 8640000000000000
  )),
	CONSTRAINT "ck_orders_completed_at" CHECK(("orders"."completed_at" IS NULL OR ((
    typeof("orders"."completed_at") = 'integer'
    AND "orders"."completed_at" >= 0
    AND "orders"."completed_at" <= 8640000000000000
  )))),
	CONSTRAINT "ck_orders_completed_by_user_id" CHECK(("orders"."completed_by_user_id" IS NULL OR ((
    typeof("orders"."completed_by_user_id") = 'text'
    AND instr("orders"."completed_by_user_id", char(0)) = 0
    AND length("orders"."completed_by_user_id") BETWEEN 1 AND 128
    AND "orders"."completed_by_user_id" NOT GLOB '*[^a-zA-Z0-9_-]*'
  )))),
	CONSTRAINT "ck_orders_cancelled_at" CHECK(("orders"."cancelled_at" IS NULL OR ((
    typeof("orders"."cancelled_at") = 'integer'
    AND "orders"."cancelled_at" >= 0
    AND "orders"."cancelled_at" <= 8640000000000000
  )))),
	CONSTRAINT "ck_orders_cancelled_by_user_id" CHECK(("orders"."cancelled_by_user_id" IS NULL OR ((
    typeof("orders"."cancelled_by_user_id") = 'text'
    AND instr("orders"."cancelled_by_user_id", char(0)) = 0
    AND length("orders"."cancelled_by_user_id") BETWEEN 1 AND 128
    AND "orders"."cancelled_by_user_id" NOT GLOB '*[^a-zA-Z0-9_-]*'
  )))),
	CONSTRAINT "ck_orders_tax_calculation" CHECK((
        "orders"."tax_minor" = (
          "orders"."subtotal_minor" / 10
          + CASE
              WHEN "orders"."subtotal_minor" % 10 >= 5 THEN 1
              ELSE 0
            END
        )
      )),
	CONSTRAINT "ck_orders_total_calculation" CHECK((
        "orders"."total_minor" = (
          "orders"."subtotal_minor" + "orders"."tax_minor" + "orders"."shipping_minor"
        )
      )),
	CONSTRAINT "ck_orders_status_consistency" CHECK((
        (
          "orders"."status" IN ('CONFIRMED', 'PAYMENT_FAILED')
          AND "orders"."completed_at" IS NULL
          AND "orders"."completed_by_user_id" IS NULL
          AND "orders"."cancelled_at" IS NULL
          AND "orders"."cancelled_by_user_id" IS NULL
        )
        OR
        (
          "orders"."status" = 'COMPLETED'
          AND "orders"."completed_at" IS NOT NULL
          AND "orders"."completed_by_user_id" IS NOT NULL
          AND "orders"."cancelled_at" IS NULL
          AND "orders"."cancelled_by_user_id" IS NULL
        )
        OR
        (
          "orders"."status" = 'CANCELLED'
          AND "orders"."completed_at" IS NULL
          AND "orders"."completed_by_user_id" IS NULL
          AND "orders"."cancelled_at" IS NOT NULL
          AND "orders"."cancelled_by_user_id" IS NOT NULL
        )
      )),
	CONSTRAINT "ck_orders_guest_access_consistency" CHECK((
        (
          "orders"."user_id" IS NULL
          AND "orders"."guest_access_expires_at" IS NOT NULL
        )
        OR
        (
          "orders"."user_id" IS NOT NULL
          AND "orders"."guest_access_expires_at" IS NULL
        )
      )),
	CONSTRAINT "ck_orders_guest_access_chronology" CHECK((
        "orders"."guest_access_expires_at" IS NULL
        OR ("orders"."guest_access_expires_at" > "orders"."created_at")
      )),
	CONSTRAINT "ck_orders_completion_chronology" CHECK((
        "orders"."completed_at" IS NULL
        OR ("orders"."completed_at" >= "orders"."created_at")
      )),
	CONSTRAINT "ck_orders_cancellation_chronology" CHECK((
        "orders"."cancelled_at" IS NULL
        OR ("orders"."cancelled_at" >= "orders"."created_at")
      ))
);
--> statement-breakpoint
CREATE INDEX `idx_orders_user_id_created_at_id` ON `orders` (`user_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `idx_orders_status_created_at_id` ON `orders` (`status`,`created_at`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_orders_order_number` ON `orders` (`order_number`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_orders_checkout_key` ON `orders` (`checkout_key`);--> statement-breakpoint
CREATE TABLE `payments` (
	`order_id` text PRIMARY KEY NOT NULL,
	`simulation_reference` text NOT NULL,
	`result` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`currency` text NOT NULL,
	`rejection_code` text,
	`processed_at` integer NOT NULL,
	`voided_at` integer,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "ck_payments_order_id" CHECK((
    typeof("payments"."order_id") = 'text'
    AND instr("payments"."order_id", char(0)) = 0
    AND length("payments"."order_id") BETWEEN 1 AND 128
    AND "payments"."order_id" NOT GLOB '*[^a-zA-Z0-9_-]*'
  )),
	CONSTRAINT "ck_payments_simulation_reference" CHECK((
    typeof("payments"."simulation_reference") = 'text'
    AND instr("payments"."simulation_reference", char(0)) = 0
    AND length(trim("payments"."simulation_reference")) > 0
  )),
	CONSTRAINT "ck_payments_result" CHECK((
        typeof("payments"."result") = 'text'
        AND "payments"."result" IN ('APPROVED', 'REJECTED')
      )),
	CONSTRAINT "ck_payments_amount_minor" CHECK((
    typeof("payments"."amount_minor") = 'integer'
    AND "payments"."amount_minor" >= 1
    AND "payments"."amount_minor" <= 9007199254740991
  )),
	CONSTRAINT "ck_payments_currency" CHECK((
        typeof("payments"."currency") = 'text'
        AND "payments"."currency" = 'USD'
      )),
	CONSTRAINT "ck_payments_rejection_code" CHECK(("payments"."rejection_code" IS NULL OR ((
    typeof("payments"."rejection_code") = 'text'
    AND instr("payments"."rejection_code", char(0)) = 0
    AND length(trim("payments"."rejection_code")) > 0
  )))),
	CONSTRAINT "ck_payments_processed_at" CHECK((
    typeof("payments"."processed_at") = 'integer'
    AND "payments"."processed_at" >= 0
    AND "payments"."processed_at" <= 8640000000000000
  )),
	CONSTRAINT "ck_payments_voided_at" CHECK(("payments"."voided_at" IS NULL OR ((
    typeof("payments"."voided_at") = 'integer'
    AND "payments"."voided_at" >= 0
    AND "payments"."voided_at" <= 8640000000000000
  )))),
	CONSTRAINT "ck_payments_rejection_consistency" CHECK((
        (
          "payments"."result" = 'APPROVED'
          AND "payments"."rejection_code" IS NULL
        )
        OR
        (
          "payments"."result" = 'REJECTED'
          AND "payments"."rejection_code" IS NOT NULL
        )
      )),
	CONSTRAINT "ck_payments_void_consistency" CHECK((
        "payments"."voided_at" IS NULL
        OR ("payments"."result" = 'APPROVED')
      )),
	CONSTRAINT "ck_payments_void_chronology" CHECK((
        "payments"."voided_at" IS NULL
        OR ("payments"."voided_at" >= "payments"."processed_at")
      ))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_payments_simulation_reference` ON `payments` (`simulation_reference`);--> statement-breakpoint
CREATE TABLE `products` (
	`id` text PRIMARY KEY NOT NULL,
	`category_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`image_url` text NOT NULL,
	`price_minor` integer NOT NULL,
	`currency` text NOT NULL,
	`stock_quantity` integer DEFAULT 0 NOT NULL,
	`rating` real NOT NULL,
	`reviews_count` integer NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`archived_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "ck_products_id" CHECK((
    typeof("products"."id") = 'text'
    AND instr("products"."id", char(0)) = 0
    AND length("products"."id") BETWEEN 1 AND 128
    AND "products"."id" NOT GLOB '*[^a-zA-Z0-9_-]*'
  )),
	CONSTRAINT "ck_products_category_id" CHECK((
    typeof("products"."category_id") = 'text'
    AND instr("products"."category_id", char(0)) = 0
    AND length("products"."category_id") BETWEEN 1 AND 128
    AND "products"."category_id" NOT GLOB '*[^a-zA-Z0-9_-]*'
  )),
	CONSTRAINT "ck_products_name" CHECK((
    ((
    typeof("products"."name") = 'text'
    AND instr("products"."name", char(0)) = 0
    AND length(trim("products"."name")) > 0
  ))
    AND length("products"."name") BETWEEN 1 AND 160
  )),
	CONSTRAINT "ck_products_description" CHECK((
    ((
    typeof("products"."description") = 'text'
    AND instr("products"."description", char(0)) = 0
    AND length(trim("products"."description")) > 0
  ))
    AND length("products"."description") BETWEEN 1 AND 5000
  )),
	CONSTRAINT "ck_products_image_url" CHECK((
    ((
    typeof("products"."image_url") = 'text'
    AND instr("products"."image_url", char(0)) = 0
    AND length(trim("products"."image_url")) > 0
  ))
    AND length("products"."image_url") BETWEEN 1 AND 2048
  )),
	CONSTRAINT "ck_products_price_minor" CHECK((
    typeof("products"."price_minor") = 'integer'
    AND "products"."price_minor" >= 1
    AND "products"."price_minor" <= 9007199254740991
  )),
	CONSTRAINT "ck_products_currency" CHECK((
        typeof("products"."currency") = 'text'
        AND "products"."currency" = 'USD'
      )),
	CONSTRAINT "ck_products_stock_quantity" CHECK((
    typeof("products"."stock_quantity") = 'integer'
    AND "products"."stock_quantity" >= 0
    AND "products"."stock_quantity" <= 10000
  )),
	CONSTRAINT "ck_products_rating" CHECK((
        typeof("products"."rating") IN ('integer', 'real')
        AND "products"."rating" >= 0
        AND "products"."rating" <= 5
      )),
	CONSTRAINT "ck_products_reviews_count" CHECK((
    typeof("products"."reviews_count") = 'integer'
    AND "products"."reviews_count" >= 0
    AND "products"."reviews_count" <= 9007199254740991
  )),
	CONSTRAINT "ck_products_version" CHECK((
    typeof("products"."version") = 'integer'
    AND "products"."version" >= 0
    AND "products"."version" <= 9007199254740991
  )),
	CONSTRAINT "ck_products_archived_at" CHECK(("products"."archived_at" IS NULL OR ((
    typeof("products"."archived_at") = 'integer'
    AND "products"."archived_at" >= 0
    AND "products"."archived_at" <= 8640000000000000
  )))),
	CONSTRAINT "ck_products_created_at" CHECK((
    typeof("products"."created_at") = 'integer'
    AND "products"."created_at" >= 0
    AND "products"."created_at" <= 8640000000000000
  )),
	CONSTRAINT "ck_products_updated_at" CHECK((
    typeof("products"."updated_at") = 'integer'
    AND "products"."updated_at" >= 0
    AND "products"."updated_at" <= 8640000000000000
  )),
	CONSTRAINT "ck_products_update_chronology" CHECK(("products"."updated_at" >= "products"."created_at")),
	CONSTRAINT "ck_products_archive_chronology" CHECK((
        "products"."archived_at" IS NULL
        OR (
          "products"."archived_at" >= "products"."created_at"
          AND "products"."archived_at" <= "products"."updated_at"
        )
      ))
);
--> statement-breakpoint
CREATE INDEX `idx_products_category_id_archived_at_name` ON `products` (`category_id`,`archived_at`,`name`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`revoked_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE restrict ON DELETE restrict,
	CONSTRAINT "ck_sessions_id" CHECK((
    typeof("sessions"."id") = 'text'
    AND instr("sessions"."id", char(0)) = 0
    AND length("sessions"."id") BETWEEN 1 AND 128
    AND "sessions"."id" NOT GLOB '*[^a-zA-Z0-9_-]*'
  )),
	CONSTRAINT "ck_sessions_user_id" CHECK((
    typeof("sessions"."user_id") = 'text'
    AND instr("sessions"."user_id", char(0)) = 0
    AND length("sessions"."user_id") BETWEEN 1 AND 128
    AND "sessions"."user_id" NOT GLOB '*[^a-zA-Z0-9_-]*'
  )),
	CONSTRAINT "ck_sessions_token_hash" CHECK((
    typeof("sessions"."token_hash") = 'text'
    AND instr("sessions"."token_hash", char(0)) = 0
    AND length("sessions"."token_hash") = 64
    AND "sessions"."token_hash" NOT GLOB '*[^0-9a-f]*'
  )),
	CONSTRAINT "ck_sessions_created_at" CHECK((
    typeof("sessions"."created_at") = 'integer'
    AND "sessions"."created_at" >= 0
    AND "sessions"."created_at" <= 8640000000000000
  )),
	CONSTRAINT "ck_sessions_expires_at" CHECK((
    typeof("sessions"."expires_at") = 'integer'
    AND "sessions"."expires_at" >= 0
    AND "sessions"."expires_at" <= 8640000000000000
  )),
	CONSTRAINT "ck_sessions_revoked_at" CHECK(("sessions"."revoked_at" IS NULL OR ((
    typeof("sessions"."revoked_at") = 'integer'
    AND "sessions"."revoked_at" >= 0
    AND "sessions"."revoked_at" <= 8640000000000000
  )))),
	CONSTRAINT "ck_sessions_expiration" CHECK(("sessions"."expires_at" > "sessions"."created_at")),
	CONSTRAINT "ck_sessions_revocation_chronology" CHECK((
        "sessions"."revoked_at" IS NULL
        OR ("sessions"."revoked_at" >= "sessions"."created_at")
      ))
);
--> statement-breakpoint
CREATE INDEX `idx_sessions_user_id` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_sessions_token_hash` ON `sessions` (`token_hash`);--> statement-breakpoint
CREATE TABLE `_shophub_system_state` (
	`id` integer PRIMARY KEY NOT NULL,
	`environment` text NOT NULL,
	`instance_id` text NOT NULL,
	`database_instance_id` text NOT NULL,
	`master_key_id` text,
	`active_generation_id` text,
	`active_generation_epoch` integer,
	`baseline_version` text,
	`initialization_status` text DEFAULT 'REQUIRED' NOT NULL,
	`initialization_completed_at` integer,
	CONSTRAINT "ck_shophub_system_state_id" CHECK((
    typeof("_shophub_system_state"."id") = 'integer'
    AND "_shophub_system_state"."id" >= 1
    AND "_shophub_system_state"."id" <= 1
  )),
	CONSTRAINT "ck_shophub_system_state_environment" CHECK((
        typeof("_shophub_system_state"."environment") = 'text'
        AND "_shophub_system_state"."environment" IN ('development', 'qa', 'ci')
      )),
	CONSTRAINT "ck_shophub_system_state_instance_id" CHECK((
    typeof("_shophub_system_state"."instance_id") = 'text'
    AND instr("_shophub_system_state"."instance_id", char(0)) = 0
    AND length("_shophub_system_state"."instance_id") BETWEEN 1 AND 63
    AND "_shophub_system_state"."instance_id" NOT GLOB '*[^a-z0-9-]*'
    AND "_shophub_system_state"."instance_id" NOT GLOB '-*'
    AND "_shophub_system_state"."instance_id" NOT GLOB '*-'
    AND "_shophub_system_state"."instance_id" NOT GLOB '*--*'
    AND "_shophub_system_state"."instance_id" NOT IN ('con', 'prn', 'aux', 'nul')
    AND "_shophub_system_state"."instance_id" NOT GLOB 'com[1-9]'
    AND "_shophub_system_state"."instance_id" NOT GLOB 'lpt[1-9]'
  )),
	CONSTRAINT "ck_shophub_system_state_database_instance_id" CHECK((
    typeof("_shophub_system_state"."database_instance_id") = 'text'
    AND instr("_shophub_system_state"."database_instance_id", char(0)) = 0
    AND length("_shophub_system_state"."database_instance_id") BETWEEN 1 AND 128
    AND "_shophub_system_state"."database_instance_id" NOT GLOB '*[^a-zA-Z0-9_-]*'
  )),
	CONSTRAINT "ck_shophub_system_state_master_key_id" CHECK(("_shophub_system_state"."master_key_id" IS NULL OR ((
    typeof("_shophub_system_state"."master_key_id") = 'text'
    AND instr("_shophub_system_state"."master_key_id", char(0)) = 0
    AND length("_shophub_system_state"."master_key_id") = 64
    AND "_shophub_system_state"."master_key_id" NOT GLOB '*[^0-9a-f]*'
  )))),
	CONSTRAINT "ck_shophub_system_state_active_generation_id" CHECK(("_shophub_system_state"."active_generation_id" IS NULL OR ((
    typeof("_shophub_system_state"."active_generation_id") = 'text'
    AND instr("_shophub_system_state"."active_generation_id", char(0)) = 0
    AND length("_shophub_system_state"."active_generation_id") BETWEEN 1 AND 128
    AND "_shophub_system_state"."active_generation_id" NOT GLOB '*[^a-zA-Z0-9_-]*'
  )))),
	CONSTRAINT "ck_shophub_system_state_active_generation_epoch" CHECK(("_shophub_system_state"."active_generation_epoch" IS NULL OR ((
    typeof("_shophub_system_state"."active_generation_epoch") = 'integer'
    AND "_shophub_system_state"."active_generation_epoch" >= 1
    AND "_shophub_system_state"."active_generation_epoch" <= 9007199254740991
  )))),
	CONSTRAINT "ck_shophub_system_state_baseline_version" CHECK(("_shophub_system_state"."baseline_version" IS NULL OR ((
    typeof("_shophub_system_state"."baseline_version") = 'text'
    AND instr("_shophub_system_state"."baseline_version", char(0)) = 0
    AND length(trim("_shophub_system_state"."baseline_version")) > 0
  )))),
	CONSTRAINT "ck_shophub_system_state_initialization_status" CHECK((
        typeof("_shophub_system_state"."initialization_status") = 'text'
        AND "_shophub_system_state"."initialization_status" IN ('REQUIRED', 'READY')
      )),
	CONSTRAINT "ck_shophub_system_state_initialization_completed_at" CHECK(("_shophub_system_state"."initialization_completed_at" IS NULL OR ((
    typeof("_shophub_system_state"."initialization_completed_at") = 'integer'
    AND "_shophub_system_state"."initialization_completed_at" >= 0
    AND "_shophub_system_state"."initialization_completed_at" <= 8640000000000000
  )))),
	CONSTRAINT "ck_shophub_system_state_security_consistency" CHECK((
        (
          "_shophub_system_state"."master_key_id" IS NULL
          AND "_shophub_system_state"."active_generation_id" IS NULL
          AND "_shophub_system_state"."active_generation_epoch" IS NULL
        )
        OR
        (
          "_shophub_system_state"."master_key_id" IS NOT NULL
          AND "_shophub_system_state"."active_generation_id" IS NOT NULL
          AND "_shophub_system_state"."active_generation_epoch" IS NOT NULL
        )
      )),
	CONSTRAINT "ck_shophub_system_state_initialization_consistency" CHECK((
        (
          "_shophub_system_state"."initialization_status" = 'REQUIRED'
          AND "_shophub_system_state"."baseline_version" IS NULL
          AND "_shophub_system_state"."initialization_completed_at" IS NULL
        )
        OR
        (
          "_shophub_system_state"."initialization_status" = 'READY'
          AND "_shophub_system_state"."baseline_version" IS NOT NULL
          AND "_shophub_system_state"."initialization_completed_at" IS NOT NULL
          AND "_shophub_system_state"."master_key_id" IS NOT NULL
          AND "_shophub_system_state"."active_generation_id" IS NOT NULL
          AND "_shophub_system_state"."active_generation_epoch" IS NOT NULL
        )
      ))
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email_normalized` text NOT NULL,
	`first_name` text NOT NULL,
	`last_name` text NOT NULL,
	`password_hash` text NOT NULL,
	`role` text DEFAULT 'CUSTOMER' NOT NULL,
	`deactivated_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "ck_users_id" CHECK((
    typeof("users"."id") = 'text'
    AND instr("users"."id", char(0)) = 0
    AND length("users"."id") BETWEEN 1 AND 128
    AND "users"."id" NOT GLOB '*[^a-zA-Z0-9_-]*'
  )),
	CONSTRAINT "ck_users_email_normalized" CHECK((
        ((
    ((
    typeof("users"."email_normalized") = 'text'
    AND instr("users"."email_normalized", char(0)) = 0
    AND length(trim("users"."email_normalized")) > 0
  ))
    AND length("users"."email_normalized") BETWEEN 1 AND 254
  ))
        AND "users"."email_normalized" = trim("users"."email_normalized")
        AND "users"."email_normalized" = lower("users"."email_normalized")
      )),
	CONSTRAINT "ck_users_first_name" CHECK((
    ((
    typeof("users"."first_name") = 'text'
    AND instr("users"."first_name", char(0)) = 0
    AND length(trim("users"."first_name")) > 0
  ))
    AND length("users"."first_name") BETWEEN 1 AND 80
  )),
	CONSTRAINT "ck_users_last_name" CHECK((
    ((
    typeof("users"."last_name") = 'text'
    AND instr("users"."last_name", char(0)) = 0
    AND length(trim("users"."last_name")) > 0
  ))
    AND length("users"."last_name") BETWEEN 1 AND 80
  )),
	CONSTRAINT "ck_users_password_hash" CHECK((
    typeof("users"."password_hash") = 'text'
    AND instr("users"."password_hash", char(0)) = 0
    AND length(trim("users"."password_hash")) > 0
  )),
	CONSTRAINT "ck_users_role" CHECK((
        typeof("users"."role") = 'text'
        AND "users"."role" IN ('CUSTOMER', 'ADMIN')
      )),
	CONSTRAINT "ck_users_deactivated_at" CHECK(("users"."deactivated_at" IS NULL OR ((
    typeof("users"."deactivated_at") = 'integer'
    AND "users"."deactivated_at" >= 0
    AND "users"."deactivated_at" <= 8640000000000000
  )))),
	CONSTRAINT "ck_users_created_at" CHECK((
    typeof("users"."created_at") = 'integer'
    AND "users"."created_at" >= 0
    AND "users"."created_at" <= 8640000000000000
  )),
	CONSTRAINT "ck_users_updated_at" CHECK((
    typeof("users"."updated_at") = 'integer'
    AND "users"."updated_at" >= 0
    AND "users"."updated_at" <= 8640000000000000
  )),
	CONSTRAINT "ck_users_update_chronology" CHECK(("users"."updated_at" >= "users"."created_at")),
	CONSTRAINT "ck_users_deactivation_chronology" CHECK((
        "users"."deactivated_at" IS NULL
        OR (
          "users"."deactivated_at" >= "users"."created_at"
          AND "users"."deactivated_at" <= "users"."updated_at"
        )
      ))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_users_email_normalized` ON `users` (`email_normalized`);