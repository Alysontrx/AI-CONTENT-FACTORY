-- AI Content Factory — Storage Buckets & Access Policies
-- Buckets organized by: {user_id}/{channel_id}/{video_id}/{version}/...

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('channel-assets', 'channel-assets', false, 10485760, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']),
  ('video-originals', 'video-originals', false, 524288000, ARRAY['video/mp4', 'video/quicktime', 'video/webm']),
  ('video-rendered', 'video-rendered', false, 524288000, ARRAY['video/mp4', 'video/webm']),
  ('video-thumbnails', 'video-thumbnails', false, 10485760, ARRAY['image/png', 'image/jpeg', 'image/webp']),
  ('voiceovers', 'voiceovers', false, 52428800, ARRAY['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/mp4']),
  ('subtitles', 'subtitles', false, 5242880, ARRAY['text/plain', 'text/vtt', 'application/x-subrip', 'application/json']),
  ('brand-assets', 'brand-assets', false, 20971520, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'font/ttf', 'font/woff2'])
ON CONFLICT (id) DO NOTHING;

-- Storage RLS: path must start with {channel_id}/ and user must have access to that channel
CREATE POLICY "storage_channel_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id IN ('channel-assets', 'video-originals', 'video-rendered', 'video-thumbnails', 'voiceovers', 'subtitles', 'brand-assets')
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND public.user_has_channel_access(((storage.foldername(name))[1])::uuid)
  );

CREATE POLICY "storage_channel_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('channel-assets', 'video-originals', 'video-rendered', 'video-thumbnails', 'voiceovers', 'subtitles', 'brand-assets')
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND public.user_can_manage_channel(((storage.foldername(name))[1])::uuid)
  );

CREATE POLICY "storage_channel_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id IN ('channel-assets', 'video-originals', 'video-rendered', 'video-thumbnails', 'voiceovers', 'subtitles', 'brand-assets')
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND public.user_can_manage_channel(((storage.foldername(name))[1])::uuid)
  );

CREATE POLICY "storage_channel_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id IN ('channel-assets', 'video-originals', 'video-rendered', 'video-thumbnails', 'voiceovers', 'subtitles', 'brand-assets')
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND public.user_can_manage_channel(((storage.foldername(name))[1])::uuid)
  );
