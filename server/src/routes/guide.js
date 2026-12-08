import { Router } from 'express';
import { ok, fail } from '../utils.js';
import { generateGuide, GuideError } from '../services/guide-service.js';
const router = Router();
router.post('/chat', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (req.body?.consent !== true) return fail(res, 400, 'Please acknowledge that your message and recent chat context are sent to Google Gemini.', 'GUIDE_CONSENT_REQUIRED');
  try {
    const result = await generateGuide({ message: req.body?.message, history: req.body?.history ?? [], language: req.body?.language === 'bn' ? 'bn' : 'en' });
    return ok(res, result);
  } catch (error) {
    if (error instanceof GuideError) return fail(res, error.status, error.message, error.code);
    return fail(res, 502, 'The Guide is temporarily unavailable. Please try again.', 'GUIDE_UNAVAILABLE');
  }
});
export default router;
