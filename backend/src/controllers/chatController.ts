import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { runAgent, runAgentStream } from '../services/agentService';
import { ChatRequest } from '../types';
import { logger } from '../lib/logger';

// In-memory conversation store (replace with Redis in production)
const conversations = new Map<string, { role: 'user' | 'assistant'; content: string }[]>();

export async function chat(req: Request, res: Response) {
  try {
    const { message, conversationId, history } = req.body as ChatRequest;

    if (!message?.trim()) {
      return res.status(400).json({ success: false, error: 'Message is required' });
    }

    const convId = conversationId || uuidv4();
    const convHistory = conversations.get(convId) || history || [];

    logger.info(`Chat [${convId}]: ${message.substring(0, 80)}`);

    const { reply, toolsUsed } = await runAgent(message, convHistory);

    convHistory.push({ role: 'user', content: message });
    convHistory.push({ role: 'assistant', content: reply });
    if (convHistory.length > 20) convHistory.splice(0, convHistory.length - 20);
    conversations.set(convId, convHistory);

    return res.json({
      success: true,
      data: { reply, conversationId: convId, toolsUsed },
    });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Chat error:', error);
    return res.status(500).json({ success: false, error: errMsg });
  }
}

export async function chatStream(req: Request, res: Response) {
  try {
    const { message, conversationId, history } = req.body as ChatRequest;

    if (!message?.trim()) {
      return res.status(400).json({ success: false, error: 'Message is required' });
    }

    const convId = conversationId || uuidv4();
    const convHistory = conversations.get(convId) || history || [];

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Conversation-Id', convId);
    res.flushHeaders();

    let fullReply = '';

    for await (const chunk of runAgentStream(message, convHistory)) {
      if (chunk.type === 'text') fullReply += chunk.data;
      res.write(`data: ${JSON.stringify(chunk.type === 'done' ? { ...chunk, conversationId: convId } : chunk)}\n\n`);
    }

    convHistory.push({ role: 'user', content: message });
    convHistory.push({ role: 'assistant', content: fullReply });
    if (convHistory.length > 20) convHistory.splice(0, convHistory.length - 20);
    conversations.set(convId, convHistory);

    res.end();
  } catch (error) {
    logger.error('Stream error:', error);
    res.write(`data: ${JSON.stringify({ type: 'error', data: 'Đã xảy ra lỗi' })}\n\n`);
    res.end();
  }
}

export function clearConversation(req: Request, res: Response) {
  conversations.delete(req.params.conversationId);
  return res.json({ success: true });
}
