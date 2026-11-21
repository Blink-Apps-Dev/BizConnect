import { asAuthClient } from "@/lib/auth/client-adapter";
import { asEnquiryStore } from "@/lib/enquiries/client-adapter";
import {
  handleEnquiryReply,
  type EnquiryEndpointDeps,
} from "@/lib/enquiries/endpoints";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Writes a message into this member's own thread.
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

export async function POST(
  request: Request,
  context: { params: Promise<{ enquiryId: string }> },
): Promise<Response> {
  const { enquiryId } = await context.params;
  return handleEnquiryReply(request, deps(), enquiryId);
}
