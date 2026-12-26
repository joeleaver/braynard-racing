// Braynard Racing's systems, in the order they run each tick.
//
// Before physics: the race's phase is read, the seats counted (who is here, what they picked), the
// race moves on (the host starts it; it ends when every kart is in), the grid hands each kart to a
// player or the game, each kart is fitted with its effects and its driver's build and takes the handling
// that gives (systems/kart_build.ts), the drivers ask (a player through their controls, a rival by reading the
// track), a county race's items are taken, used and hit (systems/items.ts), the kart turns those asks into the Vehicle's engine, brake and steer and its drift and
// boost, and the tyres take the grip the drift gives them, and its lamps come on at dusk (systems/headlights.ts), as the billboards' do (systems/sign_lamps.ts). In the open world (a Free Roam card) there is no
// lobby: each player drives their own kart (spawned from their racer's base kart while they're here, systems/players.ts), put back at the safe spot their save keeps (systems/save.ts),
// and the dev menu's tools (systems/dev_seats.ts, world.ts, dev_hold.ts, dev_view.ts) sit alongside. The sky runs
// its day: the clock, sun, weather and air (systems/world.ts), the cameras' exposure, the moon with its light, the ring and the stars (systems/moon.ts), the clay clouds, the light under cloud, the birds (systems/birds.ts), and the rain and snow. After physics: laps and places are counted
// along the track, the chase cameras follow, each player is shown their own, pollen, fireflies and leaves drift in the air round them, the music follows
// the race, a finish on the county's roads is paid (systems/race_finish.ts), and in free roam the radio plays.
import "./systems/race_phase";
import "./systems/roam";
import "./systems/seats";
import "./systems/race";
import "./systems/players";
import "./systems/grid";
import "./systems/kart_build";
import "./systems/dev_seats";
import "./systems/test_scene";
import "./systems/map_roads";
import "./systems/map";
import "./systems/save";
import "./systems/menu";
import "./systems/pull_ups";
import "./systems/road_race";
import "./systems/race_dressing";
import "./systems/settings";
import "./systems/world";
import "./systems/exposure";
import "./systems/moon";
import "./systems/clouds";
import "./systems/cloud_light";
import "./systems/birds";
import "./systems/driver";
import "./systems/signals";
import "./systems/items_field";
import "./systems/feed_sacks";
import "./systems/hazards";
import "./systems/rivals";
import "./systems/dev_hold";
import "./systems/loose_items";
import "./systems/items";
import "./systems/kart";
import "./systems/tyres";
import "./systems/dust";
import "./systems/headlights";
import "./systems/sign_lamps";
import "./systems/laps";
import "./systems/regions";
import "./systems/stats";
import "./systems/front_tyres";
import "./systems/lies_flat";
import "./systems/chase_camera";
import "./systems/views";
import "./systems/dev_view";
import "./systems/precipitation";
import "./systems/drifting";
import "./systems/music";
import "./systems/race_finish";
import "./systems/splats";
import "./systems/dance";
import "./systems/test_spin";
import "./systems/test_parts";
import "./systems/racer_life";
import "./systems/camera_shots";
import "./systems/radio";
import "./systems/telemetry";
