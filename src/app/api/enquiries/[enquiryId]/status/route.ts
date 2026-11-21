import { asAuthClient } from "@/lib/auth/client-adapter";
import { asEnquiryStore } from "@/lib/enquiries/client-adapter";
import {
  handleEnquiryStatus,
  type EnquiryEndpointDeps,
} from "@/lib/enquiries/endpoints";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Owner-side status change; the database re-checks membership from the JWT.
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

export async function PATCH(
  request: Request,
  context: { params: Promise<{ enquiryId: string }> },
): Promise<Response> {
  const { enquiryId } = await context.params;
  return handleEnquiryStatus(request, deps(), enquiryId);
}
