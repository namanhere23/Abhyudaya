ALTER TABLE "wearable_connections" ADD COLUMN "native_device_id" uuid;--> statement-breakpoint
ALTER TABLE "wearable_connections" ADD COLUMN "native_snapshot" timestamp with time zone;