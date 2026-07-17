import { NextResponse } from "next/server";

export async function GET(request: Request) {
  // 1. Authentication Check (Local)
  const apiKey = request.headers.get("x-api-key");
  const validKey = process.env.EXPORT_API_KEY;

  if (!apiKey || apiKey !== validKey) {
    return NextResponse.json(
      { error: "Unauthorized. Invalid or missing API Key." },
      { status: 401 }
    );
  }

  // 2. Parse Query Parameters
  const { searchParams } = new URL(request.url);
  const monthFilter = searchParams.get("month");

  // 3. Target URL from Env
  const targetUrl = process.env.NEXT_PUBLIC_EXPORT_API_URL;
  if (!targetUrl) {
    return NextResponse.json(
      { error: "Export API URL not configured in environment." },
      { status: 500 }
    );
  }

  try {
    // 4. Fetch from External Vercel App (Server-side bypasses CORS)
    const response = await fetch(`${targetUrl}?month=${monthFilter || ""}`, {
      headers: {
        'x-api-key': apiKey || ""
      }
    });

    if (!response.ok) {
      const errorData = await response.json();
      return NextResponse.json(
        { error: errorData.error || "External API Error" },
        { status: response.status }
      );
    }

    const data = await response.json();

    // 5. Return data to client
    return NextResponse.json(data);

  } catch (error) {
    console.error("[API Proxy Error]:", error);
    return NextResponse.json(
      { error: "Failed to fetch data from external source." },
      { status: 500 }
    );
  }
}
