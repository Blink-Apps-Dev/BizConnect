import { asAuthClient } from "@/lib/auth/client-adapter";
import { asEnquiryStore } from "@/lib/enquiries/client-adapter";
import {
  handleEnquiries,
  type EnquiryEndpointDeps,
} from "@/lib/enquiries/endpoints";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Account-scoped response: per-request cookies, no CDN caching.
export const dynamic = "force-dynamic";

function deps(): EnquiryEndpointDeps {
  return {
    env: process.env,
    createClient: async () => {
      const client = await createSupabaseServerClient();
      return {
        auth: asAuthClient(client),
        enquiries: asEnquiryStore(client),
      };
    },
  };
}

export async function GET(
  request: Request,
  context: { params: Promise<{ businessId: string }> },
): Promise<Response> {
  const { businessId } = await context.params;
  return handleEnquiries(request, deps(), businessId);
}
