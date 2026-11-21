import { asAuthClient } from "@/lib/auth/client-adapter";
import { asEnquiryStore } from "@/lib/enquiries/client-adapter";
import {
  handleLeadStatus,
  type EnquiryEndpointDeps,
} from "@/lib/enquiries/endpoints";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Lead stage changes are member-only and always leave an activity row.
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
  context: { params: Promise<{ leadId: string }> },
): Promise<Response> {
  const { leadId } = await context.params;
  return handleLeadStatus(request, deps(), leadId);
}
