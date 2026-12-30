// Scheduled entry point. It ships in the same release as the fetch handler (Technical Architecture 03).
// No schedule is configured: a production schedule needs the Owner's authorization, and the first job arrives with W-04.
export async function scheduled(): Promise<void> {}
