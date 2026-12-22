import { sources } from './jobs-sources.mjs';

export function plain(html) {
    return html.replace(/<!--[\s\S]*?-->|<(script|style|noscript|svg|head|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
        .replace(/<img\b[^>]*?\balt=["']([^"']*)["'][^>]*>/gi, ' $1 ')
        .replace(/<[^>]+>/g, ' ').replace(/&(?:nbsp|ensp|emsp|#160);/gi, ' ')
        .replace(/&amp;/g, '&').normalize('NFKC').replace(/\s+/g, ' ').trim();
}

export async function collect(handle) {
    const queue = [...sources];
    await Promise.all(Array.from({ length: 5 }, async () => {
        while (queue.length) {
            const source = queue.shift();
            try {
                const res = await fetch(source.url, {
                    headers: { 'User-Agent': 'GraduateJobsMonitor/1.0 (+daily public recruitment check)' },
                    signal: AbortSignal.timeout(22000)
                });
                if (!res.ok) throw new Error('HTTP ' + res.status);
                const html = await res.text();
                await handle(source, plain(html));
            } catch (error) {
                console.warn(source.id, error.cause?.message || error.message);
            }
        }
    }));
}
