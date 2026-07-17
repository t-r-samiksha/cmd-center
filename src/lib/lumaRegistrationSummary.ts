import { GoogleGenerativeAI } from '@google/generative-ai';
import type { RegistrationAnswerDistribution } from '@/lib/lumaRegistration';

export interface RegistrationSummaryAiResult {
  narrative: string;
  bullets: string[];
}

async function callGeminiRegistrationSummary(prompt: string): Promise<RegistrationSummaryAiResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is not configured');

  const genAI = new GoogleGenerativeAI(apiKey);
  const modelName = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const model = genAI.getGenerativeModel({ model: modelName });
  const result = await model.generateContent(prompt);
  const text = result.response.text().trim();
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('Gemini returned non-JSON response');
  const parsed = JSON.parse(jsonMatch[0]) as RegistrationSummaryAiResult;
  return {
    narrative: parsed.narrative || '',
    bullets: Array.isArray(parsed.bullets) ? parsed.bullets : [],
  };
}

export async function generateRegistrationSummaryWithAi(input: {
  eventName: string;
  respondentCount: number;
  questions: RegistrationAnswerDistribution[];
}): Promise<RegistrationSummaryAiResult> {
  const dataBlock = JSON.stringify(
    {
      respondentCount: input.respondentCount,
      questions: input.questions,
    },
    null,
    2
  );

  const capped =
    dataBlock.length > 90000 ? `${dataBlock.slice(0, 90000)}\n… (truncated)` : dataBlock;

  const prompt = `You are analyzing aggregated event registration responses for HiDevs (AI community events).

Write a leadership-ready summary so someone can understand attendee intent WITHOUT reading every raw answer.

Focus on:
- Why people are registering / what they hope to get
- Backgrounds, skill levels, roles, interests (only if present in the data)
- Common themes and notable segments (use percentages from the data when helpful)
- Actionable takeaways for marketing and programming

Rules:
- Use ONLY the aggregated distributions below. Do not invent numbers or demographics.
- Do not mention individual attendees or quote identifiable contact details.
- Use clear bullet points and short paragraphs.
- If data is thin, say so honestly.

Return ONLY valid JSON:
{
  "narrative": "2-4 paragraphs",
  "bullets": ["3-8 insight bullets; include % when the data supports it"]
}

EVENT: ${input.eventName}
RESPONDENTS INCLUDED: ${input.respondentCount}

AGGREGATED REGISTRATION DATA (answer text → count → %):
${capped}`;

  return callGeminiRegistrationSummary(prompt);
}
