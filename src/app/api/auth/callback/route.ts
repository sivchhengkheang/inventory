import { handleKidCallback } from "@/lib/kid-callback";

export async function GET(request: Request) {
  return handleKidCallback(request);
}
