import { Queue } from '@forge/events';

const queue = new Queue({ key: 'overruled-work' });

/** One concurrency key serializes all model work, which keeps within the tokens-per-minute limit. */
export async function enqueue(body) {
  await queue.push({ body, concurrency: { key: 'groq', limit: 1 } });
}
