import os
import json

music_dir = 'assets/music'
output_file = os.path.join(music_dir, 'manifest.json')

if not os.path.exists(music_dir):
    print(f"Папка {music_dir} не найдена!")
    exit(1)

tracks = [f for f in os.listdir(music_dir) if f.endswith('.mp3')]
tracks.sort() # Сортируем по алфавиту

with open(output_file, 'w', encoding='utf-8') as f:
    json.dump(tracks, f, indent=4, ensure_ascii=False)

print(f"Готово! Сгенерировано {len(tracks)} треков в {output_file}")