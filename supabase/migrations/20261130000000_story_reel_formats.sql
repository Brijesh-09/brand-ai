-- Stories (9:16 images) and reels (9:16 MP4 videos).
alter table public.generations drop constraint if exists generations_format_check;
alter table public.generations
  add constraint generations_format_check check (format in ('single', 'carousel', 'story', 'reel'));

-- Reels are stored as MP4 next to their PNG cover frames.
update storage.buckets
set allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'video/mp4'],
    file_size_limit = 52428800
where id = 'creatives';
