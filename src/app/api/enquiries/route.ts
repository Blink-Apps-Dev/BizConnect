import { asAuthClient } from "@/lib/auth/client-adapter";
import { asEnquiryStore } from "@/lib/enquiries/client-adapter";
import {
  handlePublicEnquiry,
  type EnquiryEndpointDeps,
} from "@/lib/enquiries/endpoints";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Anonymous submissions are per-request: no caching, no shared response.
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

export async function POST(request: Request): Promise<Response> {
  return handlePublicEnquiry(request, deps());
}
