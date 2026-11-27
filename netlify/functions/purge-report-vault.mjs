import pg from "pg";

const { Client } = pg;

export const config = {
  schedule: "@hourly",
};

export default async function purgeExpiredReports() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL must be configured for the report vault cleanup.");
  }

  const client = new Client({ connectionString });
  await client.connect();
  try {
    const result = await client.query(
      `delete from public.operations_deleted_reports
       where expires_at <= now()`,
    );
    console.info(`Purged ${result.rowCount ?? 0} expired report vault entries.`);
    return new Response("Expired report vault entries purged.", { status: 200 });
  } finally {
    await client.end();
  }
}
