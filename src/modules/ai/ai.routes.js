import { Router } from 'express';
import { db } from '../../config/db.js';

const router = Router();

router.post('/recommend', async (req, res) => {
  const query = String(req.body?.query ?? '').trim().slice(0, 300);
  if (!query) return res.status(400).json({ message: 'Tell us what you are looking for' });

  const products = await db.collection('products')
    .find({ status: 'approved' }, { projection: {
      name: 1, category: 1, shortDescription: 1, tags: 1, finalPrice: 1, thumbnail: 1 } })
    .sort({ totalSales: -1 }).limit(50).toArray();
  if (!products.length) return res.json({ items: [] });

  const catalog = products.map(({ _id, thumbnail, ...rest }) => ({ id: String(_id), ...rest }));
  const prompt = `Recommend up to 3 products from the catalog for the request.
Return only a JSON array like [{"id":"...","reason":"one short sentence"}]. Return [] if nothing fits.
Request: ${JSON.stringify(query)}
Catalog: ${JSON.stringify(catalog)}`;

  try {
        let response;
    for (const model of ['gemini-flash-lite-latest', 'gemini-flash-lite-latest']) {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
          signal: AbortSignal.timeout(20000),
        });
      if (response.ok) break;
    }
    if (!response.ok) throw new Error(`Gemini error ${response.status}`);
    const data = await response.json();
    const picks = JSON.parse(data.candidates[0].content.parts.map((p) => p.text ?? '').join(''));
    const items = picks.flatMap((pick) => {
      const product = products.find((p) => String(p._id) === pick.id);
      return product ? [{ ...product, reason: pick.reason }] : [];
    });
    res.json({ items });
  } catch (error) {
    console.error(error.message);
    res.status(502).json({ message: 'AI is busy right now. Please try again.' });
  }
});

export default router;
