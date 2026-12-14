set -e
node film/render.mjs
python3 film/sound.py
ffmpeg -v warning -y -framerate 30 -i renders/frames/%d.jpg -i renders/surge.wav -vf "scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p,eq=contrast=1.075:saturation=1.12:brightness=0.012" -c:v libx264 -crf 15 -preset medium -threads 7 -color_primaries bt709 -color_trc bt709 -colorspace bt709 -c:a aac -b:a 192k -movflags +faststart renders/Lower-Manhattan.mp4 2>renders/encode.log
