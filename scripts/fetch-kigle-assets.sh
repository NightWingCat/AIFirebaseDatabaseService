#!/bin/zsh
# 키글 서버(키글_메인)의 코코비 앱 리소스 중 게임에 쓰는 것만 public/assets/kigle 로 복사한다.
#   - 캐릭터/외계인: 스파인 3.8 export (atlas.txt + skel.bytes + png) — 브라우저에서 spine-canvas 로 렌더
#   - 배경: 공룡(20) · 우주 경찰(29) 앱 배경 jpg
#   - 사운드: 우주 경찰(29) · 공룡(20) 앱 BGM/효과음 mp3
#   - UI: 우주 경찰 훈장(medal) png
# 회사 리소스이므로 저장소(public)에는 올리지 않는다(.gitignore). 배포 전에 이 스크립트로 채운다.
set -e
K="${KIGLE_ROOT:-/Volumes/키글_메인/01_작업/01_앱/01_코코비}"
OUT="${0:A:h}/../public/assets/kigle"
[ -d "$K" ] || { echo "키글 서버가 마운트되지 않았습니다: $K"; exit 1; }
# 키글 서버는 읽기 전용으로만 쓴다 — 원본 수정·삭제 금지, 필요한 파일은 복사해 와서 가공한다.
# 아래 rm/cp/sips 는 모두 저장소 안의 $OUT 에만 쓴다. 혹시라도 $OUT 이 서버 쪽을 가리키면 중단.
OUT="${OUT:A}"
case "$OUT" in
  /Volumes/*|"${K:A}"*) echo "중단: 출력 경로가 키글 서버를 가리킵니다 ($OUT)"; exit 1 ;;
  */public/assets/kigle) ;;
  *) echo "중단: 예상하지 못한 출력 경로 ($OUT)"; exit 1 ;;
esac
P29="$K/29_코코비_우주_경찰"; P20="$K/20_코코비_공룡"; P56="$K/56_코코비_뱀파이어"; P57="$K/57_코코비_습관_2"
rm -rf "$OUT"; mkdir -p "$OUT"/{spine,bg,sfx,bgm,ui,space}

# 스파인: <대상 폴더> <원본 경로(확장자 제외)>  — 아틀라스 페이지 png 까지 함께 복사
spine() {
  local dst="$OUT/spine/$1" src="$2" dir="${2:h}" name="${2:t}"
  mkdir -p "$dst"
  cp "$src.atlas.txt" "$dst/$1.atlas.txt"; cp "$src.skel.bytes" "$dst/$1.skel.bytes"
  grep -E '\.png$' "$src.atlas.txt" | tr -d '\r' | while read -r p; do cp "$dir/$p" "$dst/"; done
}
# 코코비 가족
spine coco_space   "$P29/spine_export/00_common/coco"
spine lobi_space   "$P29/spine_export/00_common/lobi"
spine coco_vamp    "$P56/spine_export/00_common/coco"
spine lobi_vamp    "$P56/spine_export/00_common/lobi"
spine bob_vamp     "$P56/spine_export/00_common/bob"
spine donna_vamp   "$P56/spine_export/00_common/donna"
spine bob_home     "$P57/spine_export/00_common/bob"
spine donna_home   "$P57/spine_export/00_common/donna"
spine police_robot "$P29/spine_export/00_common/robot"
# 외계 침공군
for c in green blue yellow orange red; do spine slime_$c "$P29/spine_export/game02_color/01_color/color_slime_$c"; done
spine slime_pop    "$P29/spine_export/game02_color/01_color/color_slime_pop"
for c in orange pink red; do spine thief_$c "$P29/spine_export/game01_star/common/thief_$c"; done
spine ufo          "$P29/spine_export/common03_dispatch/dispatch_obstacle_ufo"
spine trash_robot  "$P29/spine_export/game04_trash/01_trash/trash_robot"
spine villain      "$P29/spine_export/game04_trash/common/villain"
spine meteor       "$P29/spine_export/common03_dispatch/dispatch_obstacle_meteor"

# 배경 (챕터 1~6 + 메뉴)
cp "$P20/02_home/home_back.jpg"                    "$OUT/bg/ch1.jpg"
cp "$P20/00_common/loading_back_glacier.jpg"       "$OUT/bg/ch2.jpg"
cp "$P20/00_common/loading_back_desert.jpg"        "$OUT/bg/ch3.jpg"
cp "$P29/game05_rocket/02_cutscene/back.jpg"       "$OUT/bg/ch4.jpg"
cp "$P29/game04_trash/01_trash/back_3.jpg"         "$OUT/bg/ch5.jpg"
cp "$P29/game05_rocket/01_rocket/back_0.jpg"       "$OUT/bg/ch6.jpg"
cp "$P29/02_home/back.jpg"                         "$OUT/bg/menu.jpg"

# 우주: 행성 표면 텍스처(띠 이미지 → 원 안에서 굴림) · 아이템 · 운석 · 발사대 (우주 경찰 29)
SD="$P29/spine/common03_dispatch"; SI="$P29/spine/03_intro"; SR="$P29/spine/game05_rocket/01_rocket"; SC="$P29/spine/00_common"
for f in earth_body jupiter_body mars_body mercury_body neptune_body saturn_body uranus_body venus_body; do cp "$SD/$f.png" "$OUT/space/${f%_body}.png"; done
cp "$SD/saturn_ring_back.png" "$OUT/space/saturn_ring_back.png"; cp "$SD/saturn_ring_front.png" "$OUT/space/saturn_ring_front.png"
sips -Z 512 "$SD/sun.png" --out "$OUT/space/sun.png" >/dev/null
cp "$SD/star_planet.png" "$OUT/space/item_star.png"; cp "$SD/stars_0_0.png" "$OUT/space/sparkle_0.png"; cp "$SD/stars_1_0.png" "$OUT/space/sparkle_1.png"
cp "$SI/color_planet.png" "$OUT/space/item_grow.png"; cp "$SI/comet_booster.png" "$OUT/space/booster_flame.png"
cp "$P29/game05_rocket/01_rocket/rocket_big_bomb.png" "$OUT/space/item_bomb.png"
cp "$SC/fire_0_0.png" "$OUT/space/fire.png"; cp "$SC/fire_3.png" "$OUT/space/fire_cone.png"
cp "$SR/meteor_l_0.png" "$OUT/space/meteor_l.png"; cp "$SR/meteor_m.png" "$OUT/space/meteor_m.png"; cp "$SR/meteor_s.png" "$OUT/space/meteor_s.png"
for i in 0 1 2 3 4; do cp "$SR/meteor_l_broken_$i.png" "$OUT/space/chunk_$i.png"; done
cp "$SI/launching_pad_body_0.png" "$OUT/space/launch_pad.png"
cp "$P29/game05_rocket/01_rocket/rocket_back_meteor_0.png" "$OUT/space/back_meteor_0.png"; cp "$P29/game05_rocket/01_rocket/rocket_back_meteor_1.png" "$OUT/space/back_meteor_1.png"

# BGM
B29="$P29/sound/Bgm"; B20="$P20/sound/Bgm"
cp "$B29/bgm_home.mp3"        "$OUT/bgm/menu.mp3"
cp "$B20/bgm_park_01.mp3"     "$OUT/bgm/ch1.mp3"
cp "$B20/bgm_glacier_01.mp3"  "$OUT/bgm/ch2.mp3"
cp "$B20/bgm_desert_01.mp3"   "$OUT/bgm/ch3.mp3"
cp "$B29/bgm_rocket_01.mp3"   "$OUT/bgm/ch4.mp3"
cp "$B29/bgm_trash_01.mp3"    "$OUT/bgm/ch5.mp3"
cp "$B20/bgm_arena_01.mp3"    "$OUT/bgm/boss.mp3"
cp "$B29/bgm_intro.mp3"       "$OUT/bgm/result.mp3"

# 효과음: <이름> <원본>
E29="$P29/sound/Eff"; E20="$P20/sound/Eff"
sfx() { cp "$2" "$OUT/sfx/$1.mp3"; }
# 앞쪽 무음을 잘라 내고 복사 (터지는 소리가 화면보다 늦게 들리지 않게) — ffmpeg 없으면 그냥 복사
sfxt() {
  if command -v ffmpeg >/dev/null; then
    ffmpeg -loglevel error -y -i "$2" -af "silenceremove=start_periods=1:start_threshold=-48dB,afade=t=in:d=0.004" -codec:a libmp3lame -q:a 3 "$OUT/sfx/$1.mp3"
  else cp "$2" "$OUT/sfx/$1.mp3"; fi
}
E34="$K/34_코코비_챔피언/sound/Eff"; E12="$K/12_코코비_소방관/sound/Eff"; E24="$K/24_코코비_런/sound/Eff"
E35="$K/35_코코비_캠핑/sound/Eff"; E47="$K/47_코코비_신체/sound/Eff"
# 새총: 활시위 당김 · 고무줄 삐걱 · 놓는 순간 탁
sfxt pull       "$E34/eff_bow_pull_01.mp3"
sfxt creak      "$E12/eff_rope_stretch.mp3"
sfxt snap       "$E34/eff_bow_shoot_01.mp3"
# 터지는 소리: 세기별 단계 (작음 · 중간 · 큼 · 행성)
sfxt imp_s      "$E47/eff_dust_boom_02.mp3"
sfxt imp_m      "$E24/eff_boom_04.mp3"
sfxt imp_l      "$E24/eff_boom_01.mp3"
sfxt boom_xl    "$E35/eff_boss_boom.mp3"
sfx launch      "$E29/eff_spring_01.mp3"
sfx whoosh      "$E29/eff_bomb_whoosh.mp3"
sfx land        "$E20/eff_cocobi_landing.mp3"
sfx hit_block   "$E29/eff_object_land_01.mp3"
sfx hit_metal   "$E29/eff_panel_cracking.mp3"
sfx break_block "$E29/eff_panel_break.mp3"
sfx break_rock  "$E29/eff_rock_crash.mp3"
sfx slime_hit   "$E29/eff_slime_01.mp3"
sfx slime_pop   "$E29/eff_water_ball_pop.mp3"
sfx alien_hit   "$E29/eff_alien_bounce.mp3"
sfx alien_die1  "$E29/eff_aliens_die_01.mp3"
sfx alien_die2  "$E29/eff_aliens_die_02.mp3"
sfx alien_die3  "$E29/eff_aliens_die_03.mp3"
sfx ufo_crash   "$E29/eff_spaceship_crash_01.mp3"
sfx boss_hit    "$E29/eff_alien_boss_hit_01.mp3"
sfx boss_angry  "$E29/eff_alien_boss_angry.mp3"
sfx boss_die    "$E29/eff_alien_boom.mp3"
sfx boss_warn   "$E29/eff_alien_warning.mp3"
sfx skill_lobi  "$E29/eff_item_thunder_01.mp3"
sfx skill_coco  "$E29/eff_star_boing_01.mp3"
sfx skill_papa  "$E29/eff_bomb_01.mp3"
sfx skill_mama  "$E29/eff_rocket_launch.mp3"
sfx clear       "$E29/eff_get_medal.mp3"
sfx firework    "$E29/eff_fire_work.mp3"
sfx fail        "$E29/eff_alien_sad.mp3"
sfx card        "$E29/eff_get_sticker.mp3"
sfx click       "$E29/eff_button_08.mp3"
sfx select      "$E29/eff_object_select_01.mp3"
sfx coin        "$E20/eff_coin_use.mp3"
sfx gacha_roll  "$E29/eff_scan.mp3"
sfx gacha_get   "$E29/eff_hidden_medal.mp3"
sfx upgrade     "$E20/eff_dino_upgrade_01.mp3"
sfx crit        "$E29/eff_item_hammer_01.mp3"
sfx intro       "$E29/eff_intro_warn.mp3"
sfx star        "$E29/eff_get_star.mp3"
sfx magnet      "$E29/eff_item_manet_01.mp3"
sfx magnet_pull "$E29/eff_magnet_pull_01.mp3"
sfx boost       "$E29/eff_item_missile.mp3"
sfx grow        "$E20/eff_dino_grown.mp3"
sfx bomb_get    "$E29/eff_boom_equip.mp3"
sfx meteor_boom "$E29/eff_meteor_boom_01.mp3"
sfx planet_hit  "$E29/eff_meteor_boom_02.mp3"
sfx planet_crack "$E29/eff_rock_crash.mp3"
sfx planet_boom "$E29/eff_blackhole_boom.mp3"
sfx magma_boom  "$E20/eff_magma_boom.mp3"
sfx zoom        "$E29/eff_game_zoom.mp3"
sfx space_wind  "$E29/eff_space_wind.mp3"

# UI: 훈장
for i in 00 01 02 03 04 05 06 07 08 09 10 11; do sips -Z 192 "$P29/00_common/medal_$i.png" --out "$OUT/ui/medal_$i.png" >/dev/null; done

du -sh "$OUT" "$OUT"/*
