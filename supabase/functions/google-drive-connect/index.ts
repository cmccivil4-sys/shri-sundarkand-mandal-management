Deno.serve((req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "https://shri-sundarkand-mandal-management.vercel.app",
        "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Vary": "Origin",
      },
    });
  }
  return new Response(JSON.stringify({
    error: "Google Drive integration has been discontinued for this application. No OAuth connection is available.",
    code: "INTEGRATION_DISABLED",
  }), {
    status: 410,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "https://shri-sundarkand-mandal-management.vercel.app",
      "Vary": "Origin",
    },
  });
});
