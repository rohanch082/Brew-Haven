import { Router, type Request } from 'express';
import { AppError, asyncHandler } from '../lib/http.js';
import { processRazorpayWebhook } from '../lib/orderService.js';

const router = Router();

type RequestWithRawBody = Request & { rawBody?: Buffer };

router.post(
  '/razorpay',
  asyncHandler(async (req, res) => {
    const request = req as RequestWithRawBody;
    const rawBody = Buffer.isBuffer(request.rawBody) ? request.rawBody : Buffer.from(JSON.stringify(req.body ?? {}));
    const signature = req.header('x-razorpay-signature');
    if (!signature) throw new AppError(400, 'INVALID_WEBHOOK_SIGNATURE', 'Missing webhook signature.');
    const result = await processRazorpayWebhook(rawBody, signature, req.body);
    res.json({ received: true, ...result });
  }),
);

export default router;
