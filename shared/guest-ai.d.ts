export type GuestDecision = {
  decision: "AUTO_SEND" | "NEEDS_REVIEW";
  confidence: number;
  priority: "LOW" | "NORMAL" | "HIGH";
  category: string;
  subject: string;
  aiSummary: string;
  suggestedReply: string;
  reason: string;
};
export type GuestAnalysisInput = {
  client: {
    businessName?: string;
    businessDescription?: string | null;
    systemPrompt?: string | null;
    whatsappAutoReplyConfidenceThreshold?: number;
    whatsappHumanReviewKeywords?: string | null;
  };
  incomingText: string;
  conversationMessages?: Array<{ direction: string; text: string; createdAt?: Date | string }>;
  knowledgeItems?: Array<{ title: string; category?: string | null; content: string; exampleQuestion?: string | null; exampleAnswer?: string | null }>;
  fallbackAnalysis?: Partial<GuestDecision>;
};
export type GuestPolicyInput = { decision: GuestDecision; incomingText?: string; threshold?: number; humanReviewKeywords?: string };
export function analyzeGuestAutoReply(input: GuestAnalysisInput): Promise<GuestDecision>;
export function applyGuestReplyPolicy(input: GuestPolicyInput): GuestDecision;
export function shouldAutoSendDecision(input: GuestPolicyInput): boolean;
