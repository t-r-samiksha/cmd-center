import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { db } from '@/lib/firebase';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';

// Note: we can't import leads.ts directly if it relies on browser-only Firebase SDKs in weird ways,
// but let's assume it's just raw data or we can pass context directly from the client.
// To make it flexible, the client will send the relevant context in the POST body.

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');

export async function POST(req: Request) {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json({ error: 'GEMINI_API_KEY is not set' }, { status: 500 });
    }

    const { emailContext, userContext, rewritePrompt, previousDraft } = await req.json();

    const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });

    let prompt = '';
    
    if (rewritePrompt && previousDraft) {
      prompt = `
      You are an expert executive assistant drafting an email reply.
      I previously drafted this response:
      """
      ${previousDraft}
      """
      
      I now want you to rewrite it based on this new feedback/instruction:
      "${rewritePrompt}"
      
      Original email context for reference:
      Subject: ${emailContext.subject}
      From: ${emailContext.from}
      Body: ${emailContext.body}
      
      Provide ONLY the final email body text, no extra conversational filler.
      `;
    } else {
      prompt = `
      You are an expert executive assistant. Please draft a professional reply to the following email.
      
      Original Email:
      Subject: ${emailContext.subject}
      From: ${emailContext.from}
      Body: ${emailContext.body}
      
      Additional Context (from user or CRM leads):
      ${userContext || 'No additional context provided.'}
      
      Provide ONLY the final email body text, ready to be sent. Do not include subject line unless specifically asked.
      `;
    }

    const result = await model.generateContent(prompt);
    const draftContent = result.response.text().trim();

    // Save to Firebase (drafts collection)
    const docRef = await addDoc(collection(db, 'gmail_drafts'), {
      originalEmailId: emailContext.id,
      threadId: emailContext.threadId,
      subject: `Re: ${emailContext.subject}`,
      content: draftContent,
      createdAt: serverTimestamp(),
      status: 'pending'
    });

    return NextResponse.json({ draftId: docRef.id, draftContent, subject: `Re: ${emailContext.subject}` });
  } catch (error: any) {
    console.error('Gemini Draft Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
