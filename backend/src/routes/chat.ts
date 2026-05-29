import { Router } from 'express';
import { chat, chatStream, clearConversation } from '../controllers/chatController';

const router = Router();

// POST /api/chat — Standard request/response
router.post('/', chat);

// POST /api/chat/stream — SSE streaming
router.post('/stream', chatStream);

// DELETE /api/chat/:conversationId — Clear conversation history
router.delete('/:conversationId', clearConversation);

export default router;
