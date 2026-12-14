import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { campaignDatabaseError } from './supabase-campaign-repository';
import type { CrawlerRemovalPort } from '@/services/crawler-removal';

export async function createCrawlerRemovalPort(): Promise<CrawlerRemovalPort> {
  const client = createClient(await cookies());
  return {
    async removeCrawler(crawlerId, version, confirmationName) {
      const { error } = await client.rpc('dcc_delete_crawler', { p_crawler_id: crawlerId, p_expected_version: version, p_confirmation_name: confirmationName });
      if (!error) return;
      if (error.code === '55006') throw new Error('This crawler is still in the encounter. Remove it under Combat & Initiative (or end the encounter), then try again.');
      if (error.code === '22023') throw new Error('Type the exact crawler name to confirm removal.');
      if (error.code === 'PGRST202') throw new Error('Crawler removal needs the latest database migration.');
      throw campaignDatabaseError(error);
    },
  };
}
