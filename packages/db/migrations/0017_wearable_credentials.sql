CREATE TABLE "wearable_credentials" (
	"id" uuid PRIMARY KEY NOT NULL,
	"connection_id" uuid NOT NULL,
	"challenge" text,
	"refresh_cipher" text,
	"generation" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wearable_credentials_connection_id_unique" UNIQUE("connection_id")
);
--> statement-breakpoint
ALTER TABLE "wearable_credentials" ADD CONSTRAINT "wearable_credentials_connection_id_wearable_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."wearable_connections"("id") ON DELETE cascade ON UPDATE no action;