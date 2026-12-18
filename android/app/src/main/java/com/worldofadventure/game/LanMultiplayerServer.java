package com.worldofadventure.game;

import android.content.Context;
import android.net.wifi.WifiManager;
import android.util.Base64;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Native Offline LAN Multiplayer Server for Android (zero Internet required).
 * Serves HTTP room endpoints + RFC 6455 WebSocket on local Wi-Fi (max 4 players)
 * and responds to / sends UDP LAN discovery beacons on port 41235.
 */
public class LanMultiplayerServer {
    private static final java.util.Set<String> VALID_WEATHER_STATES = new java.util.HashSet<>(java.util.Arrays.asList("clear", "rain", "storm", "snow", "fog", "cloudy", "windy", "sandstorm", "blizzard", "thunderstorm"));
    private static final int MAX_HTTP_BODY_BYTES = 65536;

    public static final int MAX_LAN_PLAYERS = 4;
    public static final int DEFAULT_LAN_PORT = 41234;
    public static final int DISCOVERY_PORT = 41235;
    private static final int WS_CLOSE_VERSION_MISMATCH = 4009;
    private static final int MAX_PLAYER_COINS = 99999;
    private static final int MAX_PLAYER_LEVEL = 50;
    private static final String DISCOVERY_MAGIC = "WOA_LAN_V1";
    private static final String WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
    private static final Pattern GAME_VERSION_PATTERN = Pattern.compile(
            "^(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?$"
    );

    private static String normalizeExactGameVersion(String raw) {
        if (raw == null) return null;
        String cleaned = raw.trim();
        if (cleaned.startsWith("v") || cleaned.startsWith("V")) {
            cleaned = cleaned.substring(1).trim();
        }
        if (cleaned.isEmpty()) return null;
        return GAME_VERSION_PATTERN.matcher(cleaned).matches() ? cleaned : null;
    }

    private static boolean isExactGameVersionMatch(String playerVersion, String roomVersion) {
        String a = normalizeExactGameVersion(playerVersion);
        String b = normalizeExactGameVersion(roomVersion);
        return a != null && b != null && a.equals(b);
    }

    private static String getHostGameVersion() {
        String normalized = normalizeExactGameVersion(BuildConfig.GAME_VERSION);
        return normalized != null ? normalized : "0.0.0-dev";
    }

    private static JSONObject buildVersionMismatchJson(String clientVersionRaw, String hostVersion) throws Exception {
        String normalizedClient = normalizeExactGameVersion(clientVersionRaw);
        String rawTrimmed = (clientVersionRaw != null && !clientVersionRaw.trim().isEmpty()) ? clientVersionRaw.trim() : null;
        String displayClient = normalizedClient != null ? normalizedClient : rawTrimmed;
        JSONObject err = new JSONObject();
        err.put("ok", false);
        err.put("accepted", false);
        err.put("error", "VERSION_MISMATCH");
        err.put("reason", "VERSION_MISMATCH");
        err.put("hostVersion", hostVersion != null ? hostVersion : JSONObject.NULL);
        err.put("clientVersion", displayClient != null ? displayClient : JSONObject.NULL);
        err.put("message", hostVersion != null
                ? "Version mismatch: host is running " + hostVersion + ", player is running " + (displayClient != null ? displayClient : "unknown") + "."
                : "Game version mismatch.");
        return err;
    }
    private static final String[] AVATAR_COLORS = {"#6ab06e", "#e5a93c", "#58b4d1", "#d96b6b"};
    private static final String[] PARTY_MARKER_COLORS = {"#3b82f6", "#10b981", "#f59e0b", "#ec4899"};
    private static final String CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final String DEFAULT_CHARACTER_ID = "male_adventurer_01";
    private static final Set<String> ALLOWED_CHARACTER_IDS = new HashSet<>(java.util.Arrays.asList(
            "male_adventurer_01", "male_knight_02", "male_nomad_03", "male_blacksmith_04",
            "male_scholar_05", "male_seafarer_06", "male_warden_07", "male_alchemist_08",
            "male_highlander_09", "male_noble_10", "male_shadow_11",
            "female_ranger_01", "female_valkyrie_02", "female_mirage_03", "female_mage_04",
            "female_captain_05", "female_herbalist_06", "female_huntress_07", "female_artisan_08",
            "female_duchess_09", "female_frost_10", "female_nomad_11"
    ));

    private static String sanitizeCharacterId(String raw, String fallback) {
        if (raw != null && ALLOWED_CHARACTER_IDS.contains(raw)) {
            return raw;
        }
        return (fallback != null && ALLOWED_CHARACTER_IDS.contains(fallback)) ? fallback : DEFAULT_CHARACTER_ID;
    }

    private static final class WeaponSpec {
        final String id;
        final double baseDamage;
        final double minDamage;
        final double maxDamage;
        final double range;
        final long cooldownMs;
        final boolean isRanged;
        final double critMult;
        final double critChance;
        final double headshotMult;
        final double minSpeed;
        final double maxSpeed;
        final double gravity;

        WeaponSpec(String id, double baseDamage, double range, long cooldownMs, double critMult, double critChance) {
            this(id, baseDamage, baseDamage, baseDamage, range, cooldownMs, false, critMult, critChance, 1.0, 0, 0, 0);
        }

        WeaponSpec(
                String id,
                double baseDamage,
                double minDamage,
                double maxDamage,
                double range,
                long cooldownMs,
                boolean isRanged,
                double critMult,
                double critChance,
                double headshotMult,
                double minSpeed,
                double maxSpeed,
                double gravity
        ) {
            this.id = id;
            this.baseDamage = baseDamage;
            this.minDamage = minDamage;
            this.maxDamage = maxDamage;
            this.range = range;
            this.cooldownMs = cooldownMs;
            this.isRanged = isRanged;
            this.critMult = critMult;
            this.critChance = critChance;
            this.headshotMult = headshotMult;
            this.minSpeed = minSpeed;
            this.maxSpeed = maxSpeed;
            this.gravity = gravity;
        }
    }

    private static final class LootDropSpec {
        final String itemId;
        final int count;
        final String label;
        final double chance;

        LootDropSpec(String itemId, int count, String label, double chance) {
            this.itemId = itemId;
            this.count = count;
            this.label = label;
            this.chance = chance;
        }
    }

    private static final class EnemyLootTableSpec {
        final boolean isBoss;
        final int personalXp;
        final int personalCoins;
        final List<LootDropSpec> personalItems;
        final boolean hasShared;
        final int sharedXpPool;
        final int sharedCoinsPool;
        final List<LootDropSpec> sharedItems;
        final List<LootDropSpec> worldDrops;

        EnemyLootTableSpec(
                boolean isBoss,
                int personalXp,
                int personalCoins,
                List<LootDropSpec> personalItems,
                boolean hasShared,
                int sharedXpPool,
                int sharedCoinsPool,
                List<LootDropSpec> sharedItems,
                List<LootDropSpec> worldDrops
        ) {
            this.isBoss = isBoss;
            this.personalXp = personalXp;
            this.personalCoins = personalCoins;
            this.personalItems = personalItems;
            this.hasShared = hasShared;
            this.sharedXpPool = sharedXpPool;
            this.sharedCoinsPool = sharedCoinsPool;
            this.sharedItems = sharedItems;
            this.worldDrops = worldDrops;
        }
    }

    private static final Map<String, WeaponSpec> LAN_WEAPON_SPECS = new HashMap<>();
    private static final Map<String, Integer> LAN_ENEMY_MAX_HP = new HashMap<>();
    private static final Map<String, Integer> LAN_ANIMAL_MAX_HP = new HashMap<>();
    private static final Map<String, Integer> LAN_ANIMAL_SEAT_CAPACITIES = new HashMap<>();
    private static final Map<String, Integer> LAN_NPC_MAX_HP = new HashMap<>();
    private static final Map<String, Integer> LAN_ENEMY_ATTACK_MAX_DAMAGE = new HashMap<>();
    private static final Map<String, EnemyLootTableSpec> LAN_ENEMY_LOOT_TABLES = new HashMap<>();

    private static final class TransportSeatRef {
        final String kind;
        final String targetId;
        final int seatIndex;
        final String role;
        TransportSeatRef(String kind, String targetId, int seatIndex, String role) {
            this.kind = kind;
            this.targetId = targetId;
            this.seatIndex = seatIndex;
            this.role = role;
        }
    }

    private static int getLanAnimalSeatCapacity(String species) {
        if (species == null) return 0;
        Integer cap = LAN_ANIMAL_SEAT_CAPACITIES.get(species.trim().toLowerCase(Locale.US));
        return cap != null && cap > 0 ? cap : 0;
    }

    private static int getLanCartSeatCapacity() {
        return 4;
    }

    private static int getLanCartRequiredPullers(String sizeClass) {
        return "large".equals(sizeClass) ? 2 : 1;
    }

    private static int getLanCartMaxPullers(String sizeClass) {
        return "large".equals(sizeClass) ? 4 : ("medium".equals(sizeClass) ? 2 : 1);
    }

    private static final double LAN_PLAYABLE_RADIUS = 3350.0;

    private static final class LanBuildingFootprintSpec {
        final double width;
        final double depth;
        final double height;
        final boolean hasDoor;
        LanBuildingFootprintSpec(double width, double depth, double height, boolean hasDoor) {
            this.width = width;
            this.depth = depth;
            this.height = height;
            this.hasDoor = hasDoor;
        }
    }

    private static final Map<String, LanBuildingFootprintSpec> LAN_SOLID_BUILDING_SPECS = new HashMap<>();

    static {
        LAN_SOLID_BUILDING_SPECS.put("wood-wall", new LanBuildingFootprintSpec(3.6, 0.34, 3.0, false));
        LAN_SOLID_BUILDING_SPECS.put("stone-wall", new LanBuildingFootprintSpec(3.6, 0.42, 3.0, false));
        LAN_SOLID_BUILDING_SPECS.put("reinforced-wall", new LanBuildingFootprintSpec(3.6, 0.46, 3.0, false));
        LAN_SOLID_BUILDING_SPECS.put("wood-half-wall", new LanBuildingFootprintSpec(3.6, 0.3, 1.5, false));
        LAN_SOLID_BUILDING_SPECS.put("timber-pillar", new LanBuildingFootprintSpec(0.45, 0.45, 3.0, false));
        LAN_SOLID_BUILDING_SPECS.put("stair-railing", new LanBuildingFootprintSpec(0.25, 3.6, 1.15, false));
        LAN_SOLID_BUILDING_SPECS.put("defensive-wall", new LanBuildingFootprintSpec(4.4, 1.1, 3.6, false));
        LAN_SOLID_BUILDING_SPECS.put("watchtower", new LanBuildingFootprintSpec(4.2, 4.2, 7.4, false));
        LAN_SOLID_BUILDING_SPECS.put("wooden-door", new LanBuildingFootprintSpec(3.6, 0.36, 3.0, true));
        LAN_SOLID_BUILDING_SPECS.put("reinforced-door", new LanBuildingFootprintSpec(3.6, 0.44, 3.0, true));
        LAN_SOLID_BUILDING_SPECS.put("framed-window", new LanBuildingFootprintSpec(3.6, 0.36, 3.0, false));
        LAN_SOLID_BUILDING_SPECS.put("timber-gate", new LanBuildingFootprintSpec(4.2, 0.5, 2.9, true));
        LAN_SOLID_BUILDING_SPECS.put("wooden-chest", new LanBuildingFootprintSpec(1.35, 0.85, 0.85, false));
        LAN_SOLID_BUILDING_SPECS.put("reinforced-storage-box", new LanBuildingFootprintSpec(1.45, 0.9, 0.92, false));
        LAN_SOLID_BUILDING_SPECS.put("build-workbench", new LanBuildingFootprintSpec(2.0, 1.0, 1.05, false));
        LAN_SOLID_BUILDING_SPECS.put("build-crafting-table", new LanBuildingFootprintSpec(1.7, 0.95, 1.05, false));
        LAN_SOLID_BUILDING_SPECS.put("build-forge", new LanBuildingFootprintSpec(2.4, 1.7, 2.0, false));
        LAN_SOLID_BUILDING_SPECS.put("build-furnace", new LanBuildingFootprintSpec(1.8, 1.8, 2.4, false));
        LAN_SOLID_BUILDING_SPECS.put("farm-water-trough", new LanBuildingFootprintSpec(2.0, 1.3, 1.25, false));
        LAN_SOLID_BUILDING_SPECS.put("wooden-fence", new LanBuildingFootprintSpec(3.4, 0.34, 1.18, false));
        LAN_SOLID_BUILDING_SPECS.put("oak-bed", new LanBuildingFootprintSpec(1.3, 2.1, 0.9, false));
        LAN_SOLID_BUILDING_SPECS.put("dining-table", new LanBuildingFootprintSpec(1.9, 1.05, 0.85, false));
        LAN_SOLID_BUILDING_SPECS.put("wooden-chair", new LanBuildingFootprintSpec(0.65, 0.65, 1.0, false));
        LAN_SOLID_BUILDING_SPECS.put("lantern-post", new LanBuildingFootprintSpec(0.65, 0.65, 2.9, false));
        LAN_SOLID_BUILDING_SPECS.put("storage-shelf", new LanBuildingFootprintSpec(1.6, 0.6, 2.05, false));
        LAN_SOLID_BUILDING_SPECS.put("stone-fireplace", new LanBuildingFootprintSpec(2.1, 1.15, 2.9, false));
    }

    private static boolean pushCircleOutOfObb2D(double[] xz, double rad, double bx, double bz, double halfW, double halfD, double yaw) {
        double dx = xz[0] - bx;
        double dz = xz[1] - bz;
        double cos = Math.cos(yaw);
        double sin = Math.sin(yaw);
        double lx = dx * cos - dz * sin;
        double lz = dx * sin + dz * cos;
        if (Math.abs(lx) >= halfW + rad || Math.abs(lz) >= halfD + rad) {
            return false;
        }
        double cx = Math.max(-halfW, Math.min(halfW, lx));
        double cz = Math.max(-halfD, Math.min(halfD, lz));
        double ox = lx - cx;
        double oz = lz - cz;
        double dSq = ox * ox + oz * oz;
        if (dSq >= rad * rad) return false;

        double plx = 0.0;
        double plz = 0.0;
        if (dSq > 1e-8) {
            double d = Math.sqrt(dSq);
            double push = rad - d + 0.02;
            plx = (ox / d) * push;
            plz = (oz / d) * push;
        } else {
            double gapX = halfW - Math.abs(lx);
            double gapZ = halfD - Math.abs(lz);
            if (gapX < gapZ) {
                plx = (lx >= 0.0 ? 1.0 : -1.0) * (gapX + rad + 0.02);
            } else {
                plz = (lz >= 0.0 ? 1.0 : -1.0) * (gapZ + rad + 0.02);
            }
        }
        xz[0] += plx * cos + plz * sin;
        xz[1] += -plx * sin + plz * cos;
        return true;
    }

    private static boolean pushCircleOutOfCircle2D(double[] xz, double rad, double cx, double cz, double cRad) {
        double dx = xz[0] - cx;
        double dz = xz[1] - cz;
        double minSep = rad + cRad;
        double dSq = dx * dx + dz * dz;
        if (dSq >= minSep * minSep) return false;
        double nx = 0.0;
        double nz = 1.0;
        double d = 0.0;
        if (dSq > 1e-8) {
            d = Math.sqrt(dSq);
            nx = dx / d;
            nz = dz / d;
        }
        double push = minSep - d + 0.02;
        xz[0] += nx * push;
        xz[1] += nz * push;
        return true;
    }

    private static double[] validateLanTransportSync(
            RoomRecord room,
            String targetKind,
            String targetId,
            String sizeClass,
            double prevX,
            double prevY,
            double prevZ,
            long prevSyncAtMs,
            double nextX,
            double nextY,
            double nextZ,
            long nowMs) {
        double[] xz = new double[]{nextX, nextZ};
        double y = Math.max(-40.0, Math.min(260.0, nextY));
        boolean corrected = y != nextY;

        double maxR = LAN_PLAYABLE_RADIUS - 2.0;
        double distOrig = Math.hypot(xz[0], xz[1]);
        if (distOrig > maxR) {
            double sc = maxR / distOrig;
            xz[0] *= sc;
            xz[1] *= sc;
            corrected = true;
        }

        if (prevSyncAtMs > 0L) {
            double dtSec = Math.max(0.05, Math.min(2.5, (nowMs - prevSyncAtMs) / 1000.0));
            double maxSpeed = "cart".equals(targetKind) ? 16.5 : 19.5;
            double maxStep = Math.max(4.5, maxSpeed * dtSec + 3.0);
            double stepDist = Math.hypot(xz[0] - prevX, xz[1] - prevZ);
            if (stepDist > maxStep) {
                double ratio = maxStep / stepDist;
                xz[0] = prevX + (xz[0] - prevX) * ratio;
                xz[1] = prevZ + (xz[1] - prevZ) * ratio;
                y = prevY + (y - prevY) * ratio;
                corrected = true;
            }
        }

        double rad = "cart".equals(targetKind)
                ? ("large".equals(sizeClass) ? 0.95 : ("medium".equals(sizeClass) ? 0.8 : 0.64))
                : 0.54;
        double entityHeight = 1.65;

        for (int pass = 0; pass < 2; pass++) {
            boolean hitAny = false;
            for (JSONObject b : room.playerBuildings.values()) {
                if (b == null) continue;
                String bid = b.optString("blueprintId", "");
                LanBuildingFootprintSpec spec = LAN_SOLID_BUILDING_SPECS.get(bid);
                if (spec == null) continue;
                String sid = b.optString("id", "");
                boolean doorOpen = b.optBoolean("doorOpen", false)
                        || Boolean.TRUE.equals(room.doors.get("pdoor_" + sid));
                if (spec.hasDoor && doorOpen) continue;
                JSONObject sc = b.optJSONObject("scale");
                double sx = sc != null ? sc.optDouble("x", 1.0) : 1.0;
                double sy = sc != null ? sc.optDouble("y", 1.0) : 1.0;
                double sz = sc != null ? sc.optDouble("z", 1.0) : 1.0;
                double by = b.optDouble("y", 0.0);
                double bMaxY = by + spec.height * sy;
                if (y >= bMaxY - 0.1 || y + entityHeight <= by + 0.05) continue;
                if (pushCircleOutOfObb2D(xz, rad, b.optDouble("x", 0.0), b.optDouble("z", 0.0),
                        spec.width * 0.5 * sx, spec.depth * 0.5 * sz, b.optDouble("yaw", 0.0))) {
                    hitAny = true;
                    corrected = true;
                }
            }

            for (JSONObject tp : room.tetherPosts.values()) {
                if (tp == null) continue;
                double tpy = tp.optDouble("y", 0.0);
                if (y >= tpy + 1.6 || y + entityHeight <= tpy - 0.2) continue;
                if (pushCircleOutOfCircle2D(xz, rad, tp.optDouble("x", 0.0), tp.optDouble("z", 0.0), 0.36)) {
                    hitAny = true;
                    corrected = true;
                }
            }

            for (JSONObject bed : room.placedBeds.values()) {
                if (bed == null) continue;
                double bedy = bed.optDouble("y", 0.0);
                if (y >= bedy + 0.95 || y + entityHeight <= bedy - 0.1) continue;
                if (pushCircleOutOfCircle2D(xz, rad, bed.optDouble("x", 0.0), bed.optDouble("z", 0.0), 0.85)) {
                    hitAny = true;
                    corrected = true;
                }
            }

            for (JSONObject oc : room.carts.values()) {
                if (oc == null || targetId.equals(oc.optString("id", ""))) continue;
                if ("animal".equals(targetKind)) {
                    JSONArray hitched = oc.optJSONArray("hitchedAnimalIds");
                    boolean isPuller = false;
                    if (hitched != null) {
                        for (int h = 0; h < hitched.length(); h++) {
                            if (targetId.equals(hitched.optString(h, ""))) {
                                isPuller = true;
                                break;
                            }
                        }
                    }
                    if (isPuller) continue;
                }
                double ocy = oc.optDouble("y", 0.0);
                if (y >= ocy + 1.55 || y + entityHeight <= ocy - 0.15) continue;
                String osc = oc.optString("sizeClass", "small");
                double hw = "large".equals(osc) ? 0.95 : ("medium".equals(osc) ? 0.8 : 0.64);
                double hd = "large".equals(osc) ? 1.58 : ("medium".equals(osc) ? 1.13 : 0.78);
                if (pushCircleOutOfObb2D(xz, rad, oc.optDouble("x", 0.0), oc.optDouble("z", 0.0),
                        hw, hd, oc.optDouble("yaw", 0.0))) {
                    hitAny = true;
                    corrected = true;
                }
            }

            if (!hitAny) break;
        }

        return new double[]{
                Math.round(xz[0] * 1000.0) / 1000.0,
                Math.round(y * 1000.0) / 1000.0,
                Math.round(xz[1] * 1000.0) / 1000.0,
                corrected ? 1.0 : 0.0
        };
    }

    private static boolean validateLanExitPosition(RoomRecord room, PlayerRecord player) {
        if (room == null || player == null) return false;
        double[] res = validateLanTransportSync(
                room,
                "animal",
                "__exit_player__",
                null,
                player.posX,
                player.posY,
                player.posZ,
                0L,
                player.posX,
                player.posY,
                player.posZ,
                System.currentTimeMillis());
        if (res[3] > 0.5) {
            player.posX = res[0];
            player.posY = res[1];
            player.posZ = res[2];
            if (player.state != null) {
                try {
                    player.state.put("x", res[0]);
                    player.state.put("y", res[1]);
                    player.state.put("z", res[2]);
                } catch (Exception ignored) {
                }
            }
            return true;
        }
        return false;
    }

    private static String[] normalizeLanSeatArray(int capacity, JSONArray existingAssignments, String fallbackDriverId, JSONArray fallbackPassengers) {
        int safeCap = Math.max(0, capacity);
        String[] seats = new String[safeCap];
        if (safeCap <= 0) return seats;
        Set<String> seen = new HashSet<>();
        if (existingAssignments != null) {
            for (int i = 0; i < existingAssignments.length(); i++) {
                JSONObject entry = existingAssignments.optJSONObject(i);
                if (entry == null) continue;
                int idx = entry.optInt("seatIndex", -1);
                String pid = optNullableString(entry, "playerId");
                if (pid == null || idx < 0 || idx >= safeCap || seats[idx] != null || seen.contains(pid)) continue;
                seats[idx] = pid;
                seen.add(pid);
            }
        }
        if (fallbackDriverId != null && !fallbackDriverId.isEmpty() && !seen.contains(fallbackDriverId)) {
            if (seats[0] == null) {
                seats[0] = fallbackDriverId;
                seen.add(fallbackDriverId);
            }
        }
        if (fallbackPassengers != null) {
            for (int i = 0; i < fallbackPassengers.length(); i++) {
                String pid = fallbackPassengers.optString(i, "");
                if (pid == null || pid.isEmpty() || "null".equals(pid) || seen.contains(pid)) continue;
                for (int s = 1; s < safeCap; s++) {
                    if (seats[s] == null) {
                        seats[s] = pid;
                        seen.add(pid);
                        break;
                    }
                }
            }
        }
        return seats;
    }

    static {
        LAN_WEAPON_SPECS.put("unarmed", new WeaponSpec("unarmed", 9, 2.1, 300, 1.0, 0.0));
        LAN_WEAPON_SPECS.put("ranger-sword", new WeaponSpec("ranger-sword", 26, 2.85, 340, 1.5, 0.18));
        LAN_WEAPON_SPECS.put("wooden-sword", new WeaponSpec("wooden-sword", 16, 2.6, 320, 1.5, 0.12));
        LAN_WEAPON_SPECS.put("iron-sword", new WeaponSpec("iron-sword", 34, 2.95, 360, 1.5, 0.2));
        LAN_WEAPON_SPECS.put("steel-sword", new WeaponSpec("steel-sword", 44, 3.05, 320, 1.5, 0.26));
        LAN_WEAPON_SPECS.put("woodland-axe", new WeaponSpec("woodland-axe", 42, 2.95, 580, 1.75, 0.15));
        LAN_WEAPON_SPECS.put("battle-axe", new WeaponSpec("battle-axe", 52, 3.1, 620, 1.75, 0.18));
        LAN_WEAPON_SPECS.put("hunter-knife", new WeaponSpec("hunter-knife", 22, 2.25, 210, 1.75, 0.34));
        LAN_WEAPON_SPECS.put("spear", new WeaponSpec("spear", 36, 3.85, 440, 1.6, 0.22));
        LAN_WEAPON_SPECS.put("stone-club", new WeaponSpec("stone-club", 22, 2.65, 620, 1.5, 0.12));
        LAN_WEAPON_SPECS.put("copper-sword", new WeaponSpec("copper-sword", 24, 2.8, 410, 1.5, 0.17));
        LAN_WEAPON_SPECS.put("bronze-spear", new WeaponSpec("bronze-spear", 30, 3.7, 520, 1.6, 0.2));
        LAN_WEAPON_SPECS.put("silver-sword", new WeaponSpec("silver-sword", 40, 3.0, 390, 1.5, 0.24));
        LAN_WEAPON_SPECS.put("hunter-bow", new WeaponSpec("hunter-bow", 32, 10, 50, 52, 360, true, 1.65, 0.24, 2.0, 15, 45, 9.8));
        LAN_WEAPON_SPECS.put("crossbow", new WeaponSpec("crossbow", 46, 16, 66, 58, 560, true, 1.65, 0.28, 2.0, 22, 56, 6.2));
    }

    private static WeaponSpec resolveLanWeaponSpec(String weaponId) {
        if (weaponId == null || weaponId.isEmpty()) return null;
        return LAN_WEAPON_SPECS.get(weaponId);
    }

    static {

        LAN_ENEMY_MAX_HP.put("bandit_scout", 65);
        LAN_ENEMY_MAX_HP.put("thorn_stalker", 50);
        LAN_ENEMY_MAX_HP.put("stone_sentinel", 120);
        LAN_ENEMY_MAX_HP.put("ancient_monster", 95);
        LAN_ENEMY_MAX_HP.put("ancient_guardian", 420);

        LAN_ANIMAL_MAX_HP.put("deer", 55);
        LAN_ANIMAL_MAX_HP.put("rabbit", 22);
        LAN_ANIMAL_MAX_HP.put("wolf", 68);
        LAN_ANIMAL_MAX_HP.put("dog", 72);
        LAN_ANIMAL_MAX_HP.put("bear", 135);
        LAN_ANIMAL_MAX_HP.put("bird", 14);
        LAN_ANIMAL_MAX_HP.put("cow", 80);
        LAN_ANIMAL_MAX_HP.put("sheep", 45);
        LAN_ANIMAL_MAX_HP.put("chicken", 16);

        LAN_ANIMAL_SEAT_CAPACITIES.put("horse", 2);
        LAN_ANIMAL_SEAT_CAPACITIES.put("pony", 2);
        LAN_ANIMAL_SEAT_CAPACITIES.put("donkey", 2);
        LAN_ANIMAL_SEAT_CAPACITIES.put("mule", 2);
        LAN_ANIMAL_SEAT_CAPACITIES.put("camel", 2);
        LAN_ANIMAL_SEAT_CAPACITIES.put("dromedary", 2);
        LAN_ANIMAL_SEAT_CAPACITIES.put("elephant", 2);
        LAN_ANIMAL_SEAT_CAPACITIES.put("ox", 1);
        LAN_ANIMAL_SEAT_CAPACITIES.put("bull", 1);
        LAN_ANIMAL_SEAT_CAPACITIES.put("water_buffalo", 1);
        LAN_ANIMAL_SEAT_CAPACITIES.put("reindeer", 1);
        LAN_ANIMAL_SEAT_CAPACITIES.put("elk", 1);
        LAN_ANIMAL_SEAT_CAPACITIES.put("moose", 1);
        LAN_ANIMAL_SEAT_CAPACITIES.put("zebra", 1);
        LAN_ANIMAL_SEAT_CAPACITIES.put("giraffe", 1);

        LAN_NPC_MAX_HP.put("guard", 140);
        LAN_NPC_MAX_HP.put("default", 100);

        LAN_ENEMY_ATTACK_MAX_DAMAGE.put("bandit_scout", 18);
        LAN_ENEMY_ATTACK_MAX_DAMAGE.put("thorn_stalker", 16);
        LAN_ENEMY_ATTACK_MAX_DAMAGE.put("stone_sentinel", 32);
        LAN_ENEMY_ATTACK_MAX_DAMAGE.put("ancient_monster", 30);
        LAN_ENEMY_ATTACK_MAX_DAMAGE.put("ancient_guardian", 58);
        LAN_ENEMY_ATTACK_MAX_DAMAGE.put("wolf", 15);
        LAN_ENEMY_ATTACK_MAX_DAMAGE.put("bear", 28);
        LAN_ENEMY_ATTACK_MAX_DAMAGE.put("default", 30);

        LAN_ENEMY_LOOT_TABLES.put("bandit_scout", new EnemyLootTableSpec(
                false, 28, 14, Collections.singletonList(new LootDropSpec("arrow", 3, null, 0.7)),
                false, 0, 0, Collections.emptyList(),
                Collections.singletonList(new LootDropSpec("hearth-loaf", 1, "Sunstone Hearth Loaf", 0.45))
        ));
        LAN_ENEMY_LOOT_TABLES.put("thorn_stalker", new EnemyLootTableSpec(
                false, 24, 10, Collections.singletonList(new LootDropSpec("meadow-herb", 1, null, 0.65)),
                false, 0, 0, Collections.emptyList(),
                Collections.singletonList(new LootDropSpec("mushroom", 1, "Forest Mushroom", 0.5))
        ));
        LAN_ENEMY_LOOT_TABLES.put("stone_sentinel", new EnemyLootTableSpec(
                false, 48, 28, Collections.singletonList(new LootDropSpec("iron-ore", 2, null, 0.85)),
                true, 24, 16, Collections.singletonList(new LootDropSpec("coal", 2, null, 1.0)),
                Collections.singletonList(new LootDropSpec("rare-mineral", 1, "Sunstone Crystal", 0.65))
        ));
        LAN_ENEMY_LOOT_TABLES.put("ancient_monster", new EnemyLootTableSpec(
                false, 42, 22, Collections.singletonList(new LootDropSpec("iron-ore", 1, null, 0.75)),
                true, 20, 14, Collections.emptyList(),
                Collections.singletonList(new LootDropSpec("apothecary-tonic", 1, "Apothecary Vitality Tonic", 0.4))
        ));
        List<LootDropSpec> bossWorldDrops = new ArrayList<>();
        bossWorldDrops.add(new LootDropSpec("gold-ore", 3, "Gold Ore Cache", 1.0));
        bossWorldDrops.add(new LootDropSpec("steel-sword", 1, "Tempered Steel Blade", 0.5));
        LAN_ENEMY_LOOT_TABLES.put("ancient_guardian", new EnemyLootTableSpec(
                true, 180, 95, Collections.singletonList(new LootDropSpec("apothecary-tonic", 1, null, 1.0)),
                true, 120, 80, Collections.singletonList(new LootDropSpec("rare-mineral", 2, null, 1.0)),
                bossWorldDrops
        ));
    }

    private final Context appContext;
    private final SecureRandom rng = new SecureRandom();
    private final AtomicInteger seqCounter = new AtomicInteger(0);
    private final ExecutorService executor = Executors.newCachedThreadPool();

    private volatile ServerSocket serverSocket;
    private volatile DatagramSocket discoverySocket;
    private volatile boolean running = false;
    private volatile int listenPort = DEFAULT_LAN_PORT;
    private WifiManager.MulticastLock multicastLock;

    private final Object roomLock = new Object();
    private RoomRecord room = null;
    private final Map<String, PlayerSession> sessions = new ConcurrentHashMap<>();
    private final List<JSONObject> chatHistory = Collections.synchronizedList(new ArrayList<>());

    private static final class PartyRecord {
        String partyId;
        String roomId;
        String leaderPlayerId;
        long createdAt;
        final List<String> memberIds = new ArrayList<>();
        JSONObject activeObjective = null;
    }

    private static final class PartyInviteRecord {
        String inviteId;
        String partyId;
        String roomId;
        String fromPlayerId;
        String fromPlayerName;
        String toPlayerId;
        String toPlayerName;
        long createdAt;
        String status = "pending";
    }

    private static final class EntityRecord {
        String id;
        String kind;
        String archetype;
        int maxHp;
        int hp;
        boolean isDead;
        long diedAtMs;
        double x;
        double y;
        double z;
        double yaw;
        String state;
        long lastUpdatedAtMs;
        int killSeq;
        final Map<String, Integer> damageByPlayer = new LinkedHashMap<>();
        String targetPlayerId = null;
        boolean isBoss = false;
        int bossPhase = 1;
        String attackState = null;
        String dialogueState = null;
        String dialoguePlayerId = null;
        String questState = null;
        String schedulePeriod = null;
        String worldId = null;
        String chunkId = null;
        Boolean loaded = null;
        JSONObject questTarget = null;
    }

    private static final class ActiveArrowRecord {
        String arrowId;
        String shooterId;
        String weaponId;
        double charge;
        double originX;
        double originY;
        double originZ;
        double dirX;
        double dirY;
        double dirZ;
        double speed;
        double gravity;
        long createdAtMs;
        boolean consumed;
    }

    private static final class RoomRecord {
        String roomId;
        String roomCode;
        String roomName;
        String gameVersion;
        String worldName;
        String worldType;
        String difficulty;
        int seed;
        String hostId;
        String hostName;
        String status;
        long createdAt;
        String worldSettingsPermission = "HOST_ONLY";
        boolean friendlyFire = false;
        JSONObject worldTime;
        JSONObject worldWeather;
        final Map<String, PlayerRecord> players = new LinkedHashMap<>();
        final Map<String, PartyRecord> parties = new LinkedHashMap<>();
        final Map<String, PartyInviteRecord> partyInvites = new LinkedHashMap<>();
        final Map<String, EntityRecord> entities = new LinkedHashMap<>();
        final Map<String, ActiveArrowRecord> activeArrows = new LinkedHashMap<>();
        final Map<String, JSONObject> bossEncounters = new LinkedHashMap<>();
        final Map<String, JSONObject> droppedItems = new LinkedHashMap<>();
        final Set<String> openedChests = new LinkedHashSet<>();
        final Set<String> collectedPickups = new LinkedHashSet<>();
        final Set<String> discoveredLandmarks = new LinkedHashSet<>();
        final Map<String, JSONObject> depletedResources = new LinkedHashMap<>();
        final Map<String, Boolean> doors = new LinkedHashMap<>();
        final Map<String, JSONObject> placedBeds = new LinkedHashMap<>();
        final Map<String, JSONObject> placedStations = new LinkedHashMap<>();
        final Map<String, JSONObject> playerBuildings = new LinkedHashMap<>();
        final Map<String, JSONObject> villagesDev = new LinkedHashMap<>();
        final Map<String, JSONObject> tamedAnimals = new LinkedHashMap<>();
        final Map<String, JSONObject> carts = new LinkedHashMap<>();
        final Map<String, JSONObject> tetherPosts = new LinkedHashMap<>();
        final Map<String, JSONObject> activeLeashes = new LinkedHashMap<>();
        final Map<String, Set<String>> perPlayerPickups = new LinkedHashMap<>();
        final Map<String, Long> transportSyncAt = new LinkedHashMap<>();
    }

    private static final class PlayerRecord {
        String playerId;
        String networkEntityId;
        String displayName;
        boolean isHost;
        boolean isReady;
        long joinedAt;
        String avatarColor;
        String characterId = DEFAULT_CHARACTER_ID;
        String partyId = null;
        boolean partyReady = false;
        long partyJoinedAt = 0;
        int level = 1;
        int xp = 0;
        int coins = 0;
        int health = 100;
        int maxHealth = 100;
        boolean isDead = false;
        Long reviveAtMs = null;
        long lastDamageAtMs = 0;
        long lastAttackAtMs = 0;
        String lastSwingId = null;
        String lastSwingWeaponId = null;
        long lastSwingAtMs = 0;
        final List<String> lastSwingTargetIds = new ArrayList<>();
        final Map<String, Long> lastEnemyAttackAtBySource = new HashMap<>();
        final List<String> claimedRewardIds = new ArrayList<>();
        double posX = 0;
        double posY = 0;
        double posZ = 4;
        double posYaw = 0;
        JSONObject state;
    }

    private static final class PlayerSession {
        final String playerId;
        final String token;
        volatile Socket socket;
        volatile OutputStream out;
        volatile boolean open = false;

        PlayerSession(String playerId, String token) {
            this.playerId = playerId;
            this.token = token;
        }

        synchronized boolean sendText(String text) {
            if (!open || out == null) return false;
            try {
                byte[] payload = text.getBytes(StandardCharsets.UTF_8);
                writeWsFrame(out, 0x1, payload);
                return true;
            } catch (IOException e) {
                open = false;
                return false;
            }
        }

        synchronized void close(int code, String reason) {
            if (!open && socket == null) return;
            open = false;
            try {
                if (out != null) {
                    byte[] r = (reason == null ? "" : reason).getBytes(StandardCharsets.UTF_8);
                    int rLen = Math.min(r.length, 100);
                    byte[] payload = new byte[2 + rLen];
                    payload[0] = (byte) ((code >> 8) & 0xFF);
                    payload[1] = (byte) (code & 0xFF);
                    System.arraycopy(r, 0, payload, 2, rLen);
                    writeWsFrame(out, 0x8, payload);
                }
            } catch (Exception ignored) {
            }
            try {
                if (socket != null) socket.close();
            } catch (Exception ignored) {
            }
            socket = null;
            out = null;
        }
    }

    public LanMultiplayerServer(Context context) {
        this.appContext = context.getApplicationContext();
    }

    public static String getPrimaryLanIp() {
        String fallback = "127.0.0.1";
        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces != null && interfaces.hasMoreElements()) {
                NetworkInterface nif = interfaces.nextElement();
                if (!nif.isUp() || nif.isLoopback()) continue;
                Enumeration<InetAddress> addrs = nif.getInetAddresses();
                while (addrs.hasMoreElements()) {
                    InetAddress addr = addrs.nextElement();
                    if (addr instanceof Inet4Address && !addr.isLoopbackAddress()) {
                        String ip = addr.getHostAddress();
                        if (ip != null && (ip.startsWith("192.168.") || ip.startsWith("10.") || ip.startsWith("172."))) {
                            return ip;
                        }
                        if (ip != null) fallback = ip;
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return fallback;
    }

    private String randomId(String prefix, int byteCount) {
        byte[] buf = new byte[byteCount];
        rng.nextBytes(buf);
        String b64 = Base64.encodeToString(buf, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
        return prefix + "_" + b64;
    }

    private String generateLanCode() {
        StringBuilder sb = new StringBuilder(4);
        for (int i = 0; i < 4; i++) {
            sb.append(CODE_CHARS.charAt(rng.nextInt(CODE_CHARS.length())));
        }
        return sb.toString();
    }

    private String sanitizeText(String raw, int maxLen, String fallback) {
        if (raw == null) return fallback;
        String cleaned = raw.replaceAll("[\\x00-\\x1F\\x7F<>]", "").trim();
        if (cleaned.length() > maxLen) cleaned = cleaned.substring(0, maxLen);
        return cleaned.isEmpty() ? fallback : cleaned;
    }

    private String sanitizeAndValidateAnimalName(String raw) {
        if (raw == null) return null;
        for (int i = 0; i < raw.length(); i++) {
            char ch = raw.charAt(i);
            if (ch <= 0x1F || ch == 0x7F
                    || (ch >= 0x200B && ch <= 0x200F)
                    || (ch >= 0x202A && ch <= 0x202E)
                    || (ch >= 0x2060 && ch <= 0x206F)
                    || ch == 0xFEFF) {
                return null;
            }
        }
        String normalized = raw.trim().replaceAll("\\s+", " ");
        if (normalized.isEmpty()) return null;
        if (normalized.matches(".*[<>{}\\[\\]`\"'\\\\].*")) return null;
        if (normalized.codePointCount(0, normalized.length()) > 24) return null;
        return normalized;
    }

    public String startHostJson(int preferredPort, String roomOptionsJson) {
        try {
            if (!running) {
                int portToTry = (preferredPort > 1024 && preferredPort < 65535) ? preferredPort : DEFAULT_LAN_PORT;
                ServerSocket ss;
                try {
                    ss = new ServerSocket();
                    ss.setReuseAddress(true);
                    ss.bind(new InetSocketAddress("0.0.0.0", portToTry));
                } catch (IOException busy) {
                    ss = new ServerSocket(0, 16, InetAddress.getByName("0.0.0.0"));
                }
                serverSocket = ss;
                listenPort = ss.getLocalPort();
                running = true;

                acquireMulticastLock();
                startAcceptLoop(ss);
                startDiscoveryResponder();
                startTimeSyncLoop();
            }

            JSONObject hostSession = null;
            if (roomOptionsJson != null && !roomOptionsJson.trim().isEmpty()) {
                hostSession = initRoom(new JSONObject(roomOptionsJson));
            }

            JSONObject status = buildStatusJson();
            status.put("ok", true);
            if (hostSession != null) {
                status.put("hostSession", hostSession);
            }
            return status.toString();
        } catch (Exception e) {
            try {
                JSONObject err = new JSONObject();
                err.put("ok", false);
                err.put("error", "LAN_START_FAILED");
                err.put("message", e.getMessage() != null ? e.getMessage() : "Unable to start Android LAN server.");
                return err.toString();
            } catch (Exception ignored) {
                return "{\"ok\":false,\"error\":\"LAN_START_FAILED\"}";
            }
        }
    }

    public String stopHostJson() {
        running = false;
        synchronized (roomLock) {
            if (room != null) {
                try {
                    JSONObject reason = new JSONObject();
                    reason.put("reason", "LAN server stopped.");
                    broadcast("ROOM_CLOSED", "server", reason, null);
                } catch (Exception ignored) {
                }
            }
            for (PlayerSession sess : sessions.values()) {
                sess.close(4000, "LAN server stopped.");
            }
            sessions.clear();
            room = null;
            chatHistory.clear();
        }
        try {
            if (discoverySocket != null) discoverySocket.close();
        } catch (Exception ignored) {
        }
        discoverySocket = null;
        try {
            if (serverSocket != null) serverSocket.close();
        } catch (Exception ignored) {
        }
        serverSocket = null;
        releaseMulticastLock();
        return "{\"ok\":true}";
    }

    public String getStatusJson() {
        return buildStatusJson().toString();
    }

    private JSONObject buildStatusJson() {
        JSONObject obj = new JSONObject();
        try {
            String ip = getPrimaryLanIp();
            obj.put("running", running);
            obj.put("ip", ip);
            obj.put("port", listenPort);
            obj.put("address", ip + ":" + listenPort);
            obj.put("baseUrl", "http://" + ip + ":" + listenPort);
            synchronized (roomLock) {
                obj.put("room", room != null ? buildRoomSnapshot() : JSONObject.NULL);
            }
        } catch (Exception ignored) {
        }
        return obj;
    }

    public String discoverLanHostsJson(int timeoutMs) {
        JSONArray results = new JSONArray();
        Map<String, JSONObject> seen = new LinkedHashMap<>();
        DatagramSocket sock = null;
        acquireMulticastLock();
        try {
            sock = new DatagramSocket();
            sock.setBroadcast(true);
            sock.setSoTimeout(300);
            byte[] probe = (DISCOVERY_MAGIC + ":DISCOVER").getBytes(StandardCharsets.UTF_8);
            sock.send(new DatagramPacket(probe, probe.length, InetAddress.getByName("255.255.255.255"), DISCOVERY_PORT));
            String localIp = getPrimaryLanIp();
            String[] parts = localIp.split("\\.");
            if (parts.length == 4) {
                String subnetBcast = parts[0] + "." + parts[1] + "." + parts[2] + ".255";
                try {
                    sock.send(new DatagramPacket(probe, probe.length, InetAddress.getByName(subnetBcast), DISCOVERY_PORT));
                } catch (Exception ignored) {
                }
            }

            long deadline = System.currentTimeMillis() + Math.max(400, Math.min(3500, timeoutMs));
            byte[] buf = new byte[2048];
            while (System.currentTimeMillis() < deadline) {
                try {
                    DatagramPacket pkt = new DatagramPacket(buf, buf.length);
                    sock.receive(pkt);
                    String text = new String(pkt.getData(), 0, pkt.getLength(), StandardCharsets.UTF_8);
                    JSONObject data = new JSONObject(text);
                    if (DISCOVERY_MAGIC.equals(data.optString("magic"))
                            && "ANNOUNCE".equals(data.optString("type"))
                            && !data.optString("roomId").isEmpty()) {
                        String hostIp = pkt.getAddress() != null ? pkt.getAddress().getHostAddress() : data.optString("ip");
                        int port = data.optInt("port", DEFAULT_LAN_PORT);
                        data.put("ip", hostIp);
                        data.put("port", port);
                        data.put("address", hostIp + ":" + port);
                        data.put("baseUrl", "http://" + hostIp + ":" + port);
                        data.put("maxPlayers", MAX_LAN_PLAYERS);
                        seen.put(hostIp + ":" + port, data);
                    }
                } catch (IOException ignoredTimeout) {
                    // Continue until deadline
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (sock != null) {
                try {
                    sock.close();
                } catch (Exception ignored) {
                }
            }
            if (!running) {
                releaseMulticastLock();
            }
        }
        for (JSONObject item : seen.values()) {
            results.put(item);
        }
        return results.toString();
    }

    private void acquireMulticastLock() {
        try {
            if (multicastLock != null && multicastLock.isHeld()) return;
            WifiManager wm = (WifiManager) appContext.getSystemService(Context.WIFI_SERVICE);
            if (wm != null) {
                multicastLock = wm.createMulticastLock("woa_lan_discovery");
                multicastLock.setReferenceCounted(false);
                multicastLock.acquire();
            }
        } catch (Exception ignored) {
        }
    }

    private void releaseMulticastLock() {
        try {
            if (multicastLock != null && multicastLock.isHeld()) {
                multicastLock.release();
            }
        } catch (Exception ignored) {
        }
        multicastLock = null;
    }

    private void startAcceptLoop(final ServerSocket ss) {
        executor.execute(() -> {
            while (running && !ss.isClosed()) {
                try {
                    final Socket client = ss.accept();
                    executor.execute(() -> handleClientSocket(client));
                } catch (IOException ignored) {
                    if (!running) break;
                }
            }
        });
    }

    private void startTimeSyncLoop() {
        executor.execute(() -> {
            while (running) {
                try {
                    Thread.sleep(5000);
                } catch (InterruptedException ignored) {
                    break;
                }
                if (!running) break;
                synchronized (roomLock) {
                    if (room == null || !"in-game".equals(room.status)) continue;
                    boolean hasOpen = false;
                    for (PlayerSession s : sessions.values()) {
                        if (s.open) {
                            hasOpen = true;
                            break;
                        }
                    }
                    if (!hasOpen) continue;
                    try {
                        long now = System.currentTimeMillis();
                        JSONObject wt = materializeWorldTime(now);
                        JSONObject out = new JSONObject();
                        out.put("worldTime", wt);
                        out.put("serverTimestamp", now);
                        out.put("updatedBy", room.hostId);
                        broadcast("WORLD_TIME_CHANGED", "server", out, null);
                    } catch (Exception ignored) {
                    }
                }
            }
        });
    }

    private JSONObject materializeWorldTime(long now) throws Exception {
        if (room == null || room.worldTime == null) {
            JSONObject def = new JSONObject();
            def.put("worldHours", 8.5);
            def.put("dayCount", 1);
            def.put("timeScale", 1.0);
            def.put("paused", false);
            def.put("fullDayDurationSeconds", 360);
            def.put("anchorServerMs", now);
            return def;
        }
        JSONObject wt = room.worldTime;
        double fullDaySec = wt.optDouble("fullDayDurationSeconds", 360.0);
        if (Double.isNaN(fullDaySec) || Double.isInfinite(fullDaySec)) fullDaySec = 360.0;
        fullDaySec = Math.max(30.0, Math.min(1800.0, fullDaySec));

        double timeScale = wt.optDouble("timeScale", 1.0);
        if (Double.isNaN(timeScale) || Double.isInfinite(timeScale)) timeScale = 1.0;
        timeScale = Math.max(0.0, Math.min(10.0, timeScale));

        double worldHours = wt.optDouble("worldHours", 8.5);
        if (Double.isNaN(worldHours) || Double.isInfinite(worldHours)) worldHours = 8.5;
        worldHours = ((worldHours % 24.0) + 24.0) % 24.0;

        int dayCount = Math.max(1, wt.optInt("dayCount", 1));
        boolean paused = wt.optBoolean("paused", false);
        long anchorMs = wt.optLong("anchorServerMs", now);

        if (!paused && timeScale > 0 && fullDaySec > 0 && now > anchorMs) {
            double elapsedSec = Math.max(0.0, (now - anchorMs) / 1000.0);
            double total = worldHours + elapsedSec * (24.0 / fullDaySec) * timeScale;
            if (total >= 24.0) {
                dayCount += (int) Math.floor(total / 24.0);
            }
            worldHours = ((total % 24.0) + 24.0) % 24.0;
        }

        worldHours = Math.round(worldHours * 1000.0) / 1000.0;
        wt.put("worldHours", worldHours);
        wt.put("dayCount", dayCount);
        wt.put("timeScale", timeScale);
        wt.put("paused", paused);
        wt.put("fullDayDurationSeconds", fullDaySec);
        wt.put("anchorServerMs", now);
        return new JSONObject(wt.toString());
    }

    private JSONObject serializeParty(PartyRecord party) throws Exception {
        JSONObject po = new JSONObject();
        po.put("partyId", party.partyId);
        po.put("roomId", party.roomId);
        po.put("leaderPlayerId", party.leaderPlayerId);
        po.put("maxMembers", MAX_LAN_PLAYERS);
        po.put("createdAt", party.createdAt);
        po.put("activeObjective", party.activeObjective != null ? new JSONObject(party.activeObjective.toString()) : JSONObject.NULL);
        JSONArray members = new JSONArray();
        int idx = 0;
        for (String pid : party.memberIds) {
            PlayerRecord p = room != null ? room.players.get(pid) : null;
            if (p == null) continue;
            JSONObject mo = new JSONObject();
            mo.put("playerId", p.playerId);
            mo.put("displayName", p.displayName);
            mo.put("avatarColor", p.avatarColor);
            mo.put("level", p.level);
            mo.put("health", p.health);
            mo.put("maxHealth", p.maxHealth);
            mo.put("isDead", p.isDead);
            mo.put("online", true);
            mo.put("isReady", p.partyReady);
            mo.put("joinedAt", p.partyJoinedAt > 0 ? p.partyJoinedAt : p.joinedAt);
            mo.put("markerIndex", idx);
            mo.put("markerColor", PARTY_MARKER_COLORS[idx % PARTY_MARKER_COLORS.length]);
            members.put(mo);
            idx++;
        }
        po.put("members", members);
        return po;
    }

    private JSONObject serializePartyInvite(PartyInviteRecord inv) throws Exception {
        JSONObject o = new JSONObject();
        o.put("inviteId", inv.inviteId);
        o.put("partyId", inv.partyId);
        o.put("roomId", inv.roomId);
        o.put("fromPlayerId", inv.fromPlayerId);
        o.put("fromPlayerName", inv.fromPlayerName);
        o.put("toPlayerId", inv.toPlayerId);
        o.put("toPlayerName", inv.toPlayerName);
        o.put("createdAt", inv.createdAt);
        o.put("status", inv.status);
        return o;
    }

    private JSONObject buildPartySnapshotForPlayer(String playerId) throws Exception {
        JSONObject snap = new JSONObject();
        if (room == null) {
            snap.put("party", JSONObject.NULL);
            snap.put("pendingInvites", new JSONArray());
            snap.put("outgoingInvites", new JSONArray());
            return snap;
        }
        PlayerRecord p = room.players.get(playerId);
        PartyRecord party = (p != null && p.partyId != null) ? room.parties.get(p.partyId) : null;
        snap.put("party", party != null ? serializeParty(party) : JSONObject.NULL);
        JSONArray pending = new JSONArray();
        JSONArray outgoing = new JSONArray();
        for (PartyInviteRecord inv : room.partyInvites.values()) {
            if (!"pending".equals(inv.status)) continue;
            if (playerId.equals(inv.toPlayerId)) pending.put(serializePartyInvite(inv));
            if (playerId.equals(inv.fromPlayerId)) outgoing.put(serializePartyInvite(inv));
        }
        snap.put("pendingInvites", pending);
        snap.put("outgoingInvites", outgoing);
        return snap;
    }

    private void broadcastAllPartyStates() {
        if (room == null) return;
        for (String pid : room.players.keySet()) {
            try {
                sendTo(pid, "PARTY_STATE", buildPartySnapshotForPlayer(pid));
            } catch (Exception ignored) {
            }
        }
    }

    private void removePlayerFromParty(String playerId) {
        if (room == null) return;
        List<String> toRemove = new ArrayList<>();
        for (Map.Entry<String, PartyInviteRecord> e : room.partyInvites.entrySet()) {
            if (playerId.equals(e.getValue().fromPlayerId) || playerId.equals(e.getValue().toPlayerId)) {
                toRemove.add(e.getKey());
            }
        }
        for (String invId : toRemove) {
            room.partyInvites.remove(invId);
        }
        PlayerRecord p = room.players.get(playerId);
        if (p == null || p.partyId == null) return;
        PartyRecord party = room.parties.get(p.partyId);
        p.partyId = null;
        p.partyReady = false;
        if (party == null) return;
        party.memberIds.remove(playerId);
        if (party.memberIds.isEmpty()) {
            room.parties.remove(party.partyId);
        } else if (playerId.equals(party.leaderPlayerId)) {
            party.leaderPlayerId = party.memberIds.get(0);
        }
    }

    private JSONObject buildWorldSnapshotForPlayer(String playerId, long now) throws Exception {
        JSONObject ws = new JSONObject();
        JSONArray chestsArr = new JSONArray();
        for (String cid : room.openedChests) chestsArr.put(cid);
        ws.put("openedChests", chestsArr);

        JSONArray pickupsArr = new JSONArray();
        for (String pid : room.collectedPickups) pickupsArr.put(pid);
        ws.put("collectedPickups", pickupsArr);

        JSONArray depletedArr = new JSONArray();
        for (JSONObject r : room.depletedResources.values()) {
            depletedArr.put(new JSONObject(r.toString()));
        }
        ws.put("depletedResources", depletedArr);

        JSONArray doorsArr = new JSONArray();
        for (Map.Entry<String, Boolean> de : room.doors.entrySet()) {
            JSONObject doorObj = new JSONObject();
            doorObj.put("id", de.getKey());
            doorObj.put("isOpen", Boolean.TRUE.equals(de.getValue()));
            doorsArr.put(doorObj);
        }
        ws.put("doors", doorsArr);

        JSONArray bedsArr = new JSONArray();
        for (JSONObject b : room.placedBeds.values()) bedsArr.put(new JSONObject(b.toString()));
        ws.put("placedBeds", bedsArr);

        JSONArray stationsArr = new JSONArray();
        for (JSONObject s : room.placedStations.values()) stationsArr.put(new JSONObject(s.toString()));
        ws.put("placedStations", stationsArr);

        JSONArray buildingsArr = new JSONArray();
        for (JSONObject b : room.playerBuildings.values()) buildingsArr.put(new JSONObject(b.toString()));
        ws.put("playerBuildings", buildingsArr);

        JSONArray villagesArr = new JSONArray();
        for (JSONObject v : room.villagesDev.values()) villagesArr.put(new JSONObject(v.toString()));
        ws.put("villagesDev", villagesArr);

        JSONArray tamedArr = new JSONArray();
        for (JSONObject ta : room.tamedAnimals.values()) {
            ensureLanAnimalSeats(ta);
            tamedArr.put(new JSONObject(ta.toString()));
        }
        ws.put("tamedAnimals", tamedArr);

        JSONArray cartsArr = new JSONArray();
        for (JSONObject c : room.carts.values()) {
            ensureLanCartSeats(c);
            cartsArr.put(new JSONObject(c.toString()));
        }
        ws.put("carts", cartsArr);

        JSONArray postsArr = new JSONArray();
        for (JSONObject p : room.tetherPosts.values()) {
            postsArr.put(new JSONObject(p.toString()));
        }
        ws.put("tetherPosts", postsArr);

        JSONArray leashesArr = new JSONArray();
        for (JSONObject l : room.activeLeashes.values()) {
            leashesArr.put(new JSONObject(l.toString()));
        }
        ws.put("activeLeashes", leashesArr);

        JSONArray droppedArr = new JSONArray();
        for (JSONObject d : room.droppedItems.values()) {
            droppedArr.put(new JSONObject(d.toString()));
        }
        ws.put("droppedItems", droppedArr);
        ws.put("quests", new JSONArray());
        JSONArray landmarks = new JSONArray();
        if (room.discoveredLandmarks.isEmpty()) {
            landmarks.put("spawn-glade");
        } else {
            for (String lm : room.discoveredLandmarks) landmarks.put(lm);
        }
        ws.put("discoveredLandmarks", landmarks);

        JSONArray deadArr = new JSONArray();
        JSONArray entStatesArr = new JSONArray();
        for (EntityRecord ent : room.entities.values()) {
            if (ent.isDead) {
                JSONObject de = new JSONObject();
                de.put("id", ent.id);
                de.put("kind", ent.kind);
                deadArr.put(de);
            }
            JSONObject es = new JSONObject();
            es.put("id", ent.id);
            es.put("kind", ent.kind);
            es.put("archetype", ent.archetype);
            es.put("x", ent.x);
            es.put("y", ent.y);
            es.put("z", ent.z);
            es.put("yaw", ent.yaw);
            es.put("state", ent.state);
            es.put("hp", ent.hp);
            es.put("maxHp", ent.maxHp);
            es.put("isDead", ent.isDead);
            es.put("alive", !ent.isDead);
            if (ent.targetPlayerId != null) es.put("targetPlayerId", ent.targetPlayerId);
            if (ent.isBoss) {
                es.put("isBoss", true);
                es.put("bossPhase", ent.bossPhase);
            }
            if (ent.attackState != null) es.put("attackState", ent.attackState);
            entStatesArr.put(es);
        }
        ws.put("deadEntities", deadArr);
        ws.put("entityStates", entStatesArr);

        ws.put("worldSettingsPermission", room.worldSettingsPermission);
        JSONObject worldSettings = new JSONObject();
        worldSettings.put("worldType", room.worldType);
        worldSettings.put("difficulty", room.difficulty);
        worldSettings.put("pvpEnabled", false);
        worldSettings.put("friendlyFire", room.friendlyFire);
        worldSettings.put("staminaUnlimited", "creative".equals(room.worldType));
        worldSettings.put("spawnX", 0);
        worldSettings.put("spawnY", 0);
        worldSettings.put("spawnZ", 4);
        ws.put("worldSettings", worldSettings);
        ws.put("worldTime", materializeWorldTime(now));
        ws.put("worldWeather", new JSONObject(room.worldWeather.toString()));
        ws.put("serverTimestamp", now);
        ws.put("partyState", buildPartySnapshotForPlayer(playerId));
        ws.put("coopQuests", new JSONArray());

        JSONArray bossArr = new JSONArray();
        for (JSONObject b : room.bossEncounters.values()) {
            bossArr.put(new JSONObject(b.toString()));
        }
        ws.put("bossEncounters", bossArr);

        PlayerRecord player = room.players.get(playerId);
        if (player != null) {
            ws.put("coins", player.coins);
            ws.put("xp", player.xp);
            ws.put("level", player.level);
            JSONObject pPos = new JSONObject();
            pPos.put("x", player.posX);
            pPos.put("y", player.posY);
            pPos.put("z", player.posZ);
            pPos.put("yaw", player.posYaw);
            ws.put("playerPosition", pPos);
            ws.put("playerVitals", buildPlayerVitalsPayload(player));
        }
        return ws;
    }

    private void recordWorldStateGameEvent(String eventName, JSONObject data, String playerId, long now) {
        if (room == null || data == null) return;
        try {
            switch (eventName) {
                case "CHEST_OPENED": {
                    String chestId = data.optString("chestId", "");
                    if (!chestId.isEmpty()) room.openedChests.add(chestId);
                    break;
                }
                case "PLAYER_COLLECTED_RESOURCE": {
                    String nodeId = data.optString("nodeId", "");
                    if (!nodeId.isEmpty()) {
                        JSONObject r = new JSONObject();
                        r.put("id", nodeId);
                        r.put("usesRemaining", data.optInt("usesRemaining", 0));
                        r.put("regenAtMs", now + 90000L);
                        room.depletedResources.put(nodeId, r);
                    }
                    break;
                }
                case "ITEM_DROPPED": {
                    String dropId = data.optString("dropId", "");
                    String itemId = data.optString("itemId", "");
                    if (!dropId.isEmpty() && !itemId.isEmpty()) {
                        JSONObject d = new JSONObject();
                        d.put("id", dropId);
                        d.put("itemId", itemId);
                        d.put("count", Math.max(1, data.optInt("count", 1)));
                        d.put("label", data.optString("label", itemId));
                        d.put("x", data.optDouble("x", 0.0));
                        d.put("y", data.optDouble("y", 0.0));
                        d.put("z", data.optDouble("z", 0.0));
                        d.put("droppedBy", playerId);
                        room.droppedItems.put(dropId, d);
                    }
                    break;
                }
                case "ITEM_PICKED_UP": {
                    String pickupId = data.optString("pickupId", "");
                    if (!pickupId.isEmpty()) {
                        if (data.optBoolean("isPlayerDrop", false)) {
                            room.droppedItems.remove(pickupId);
                        } else if (data.optBoolean("perPlayer", false)) {
                            Set<String> set = room.perPlayerPickups.get(pickupId);
                            if (set == null) {
                                set = new LinkedHashSet<>();
                                room.perPlayerPickups.put(pickupId, set);
                            }
                            set.add(playerId);
                        } else {
                            room.collectedPickups.add(pickupId);
                        }
                    }
                    break;
                }
                case "DOOR_OPENED":
                case "DOOR_CLOSED": {
                    String doorId = data.optString("doorId", "");
                    if (!doorId.isEmpty()) {
                        room.doors.put(doorId, "DOOR_OPENED".equals(eventName));
                    }
                    break;
                }
                case "BED_PLACED": {
                    String bedId = data.optString("bedId", "");
                    if (!bedId.isEmpty()) {
                        JSONObject b = new JSONObject();
                        b.put("id", bedId);
                        b.put("x", data.optDouble("x", 0.0));
                        b.put("y", data.optDouble("y", 0.0));
                        b.put("z", data.optDouble("z", 0.0));
                        b.put("yaw", data.optDouble("yaw", 0.0));
                        b.put("ownerId", data.optString("ownerId", playerId));
                        room.placedBeds.put(bedId, b);
                    }
                    break;
                }
                case "STATION_PLACED": {
                    String stationId = data.optString("stationId", "");
                    if (!stationId.isEmpty()) {
                        JSONObject s = new JSONObject();
                        s.put("id", stationId);
                        s.put("stationType", "furnace".equals(data.optString("stationType")) ? "furnace" : "crafting_table");
                        s.put("x", data.optDouble("x", 0.0));
                        s.put("y", data.optDouble("y", 0.0));
                        s.put("z", data.optDouble("z", 0.0));
                        s.put("yaw", data.optDouble("yaw", 0.0));
                        s.put("ownerId", data.optString("ownerId", playerId));
                        room.placedStations.put(stationId, s);
                    }
                    break;
                }
                case "WORLD_EVENT": {
                    if ("landmark_discovered".equals(data.optString("kind")) && !data.optString("landmarkId", "").isEmpty()) {
                        room.discoveredLandmarks.add(data.optString("landmarkId"));
                    }
                    break;
                }
                case "PLAYER_BUILD_PLACE": {
                    String sid = data.optString("structureId", "");
                    String bid = data.optString("blueprintId", "");
                    if (!sid.isEmpty() && !bid.isEmpty() && !room.playerBuildings.containsKey(sid)) {
                        JSONObject st = new JSONObject();
                        st.put("id", sid);
                        st.put("blueprintId", bid);
                        st.put("x", data.optDouble("x", 0.0));
                        st.put("y", data.optDouble("y", 0.0));
                        st.put("z", data.optDouble("z", 0.0));
                        st.put("yaw", data.optDouble("yaw", 0.0));
                        if (data.has("scale") && data.optJSONObject("scale") != null) {
                            st.put("scale", data.optJSONObject("scale"));
                        } else if (data.has("scaleX") && data.has("scaleY") && data.has("scaleZ")) {
                            JSONObject sc = new JSONObject();
                            sc.put("x", data.optDouble("scaleX", 1.0));
                            sc.put("y", data.optDouble("scaleY", 1.0));
                            sc.put("z", data.optDouble("scaleZ", 1.0));
                            st.put("scale", sc);
                        }
                        if (data.has("gridWidth")) {
                            st.put("gridWidth", data.optInt("gridWidth", 1));
                        }
                        if (data.has("gridDepth")) {
                            st.put("gridDepth", data.optInt("gridDepth", 1));
                        }
                        if (data.has("structuralConnections") && data.optJSONArray("structuralConnections") != null) {
                            st.put("structuralConnections", data.optJSONArray("structuralConnections"));
                        } else if (data.has("connectionsCsv") && !data.optString("connectionsCsv", "").isEmpty()) {
                            JSONArray arr = new JSONArray();
                            for (String part : data.optString("connectionsCsv", "").split(",")) {
                                if (!part.isEmpty()) arr.put(part);
                            }
                            if (arr.length() > 0) st.put("structuralConnections", arr);
                        }
                        st.put("structureHp", data.optDouble("structureHp", 100.0));
                        st.put("maxStructureHp", data.optDouble("maxStructureHp", 100.0));
                        st.put("ownerId", data.optString("ownerId", playerId));
                        st.put("ownerName", data.optString("ownerName", "Explorer"));
                        st.put("permissionScope", data.optString("permissionScope", "owner"));
                        st.put("createdAtMs", data.optLong("createdAtMs", now));
                        room.playerBuildings.put(sid, st);
                    }
                    break;
                }
                case "PLAYER_BUILD_REPAIR": {
                    String sid = data.optString("structureId", "");
                    JSONObject st = sid.isEmpty() ? null : room.playerBuildings.get(sid);
                    if (st != null && data.has("structureHp")) {
                        st.put("structureHp", data.optDouble("structureHp"));
                    }
                    break;
                }
                case "PLAYER_BUILD_UPGRADE": {
                    String sid = data.optString("structureId", "");
                    String bid = data.optString("blueprintId", "");
                    JSONObject st = sid.isEmpty() ? null : room.playerBuildings.get(sid);
                    if (st != null && !bid.isEmpty()) {
                        st.put("blueprintId", bid);
                    }
                    break;
                }
                case "PLAYER_BUILD_PERMS": {
                    String sid = data.optString("structureId", "");
                    String scope = data.optString("permissionScope", "");
                    JSONObject st = sid.isEmpty() ? null : room.playerBuildings.get(sid);
                    if (st != null && !scope.isEmpty()) {
                        st.put("permissionScope", scope);
                    }
                    break;
                }
                case "PLAYER_BUILD_DEMOLISH": {
                    String sid = data.optString("structureId", "");
                    if (!sid.isEmpty()) {
                        room.playerBuildings.remove(sid);
                    }
                    break;
                }
                case "PLAYER_FARM_TILL": {
                    String sid = data.optString("structureId", "");
                    JSONObject st = sid.isEmpty() ? null : room.playerBuildings.get(sid);
                    if (st != null) {
                        st.put("farmSoilPrepared", true);
                        st.put("farmStage", 1);
                    }
                    break;
                }
                case "PLAYER_FARM_PLANT": {
                    String sid = data.optString("structureId", "");
                    String cid = data.optString("cropId", "");
                    JSONObject st = sid.isEmpty() ? null : room.playerBuildings.get(sid);
                    if (st != null && !cid.isEmpty()) {
                        st.put("farmCropId", cid);
                        st.put("farmStage", 2);
                    }
                    break;
                }
                case "PLAYER_FARM_WATER": {
                    String sid = data.optString("structureId", "");
                    JSONObject st = sid.isEmpty() ? null : room.playerBuildings.get(sid);
                    if (st != null) {
                        st.put("farmWaterLevel", 1);
                    }
                    break;
                }
                case "PLAYER_FARM_HARVEST": {
                    String sid = data.optString("structureId", "");
                    JSONObject st = sid.isEmpty() ? null : room.playerBuildings.get(sid);
                    if (st != null) {
                        st.put("farmStage", 1);
                        st.put("farmProgress", 0);
                        st.remove("farmCropId");
                    }
                    break;
                }
                case "VILLAGE_REPAIR":
                case "VILLAGE_PROJECT":
                case "VILLAGE_DEFENSE_WON":
                case "MERCHANT_BUY":
                case "MERCHANT_SELL": {
                    String vid = data.optString("villageId", "");
                    if (vid.isEmpty()) break;
                    JSONObject rec = room.villagesDev.get(vid);
                    if (rec == null) {
                        rec = new JSONObject();
                        rec.put("villageId", vid);
                        rec.put("level", 1);
                        rec.put("progressXp", 0);
                        rec.put("reputationPoints", 0);
                        rec.put("completedRepairIds", new JSONArray());
                        rec.put("completedProjectIds", new JSONArray());
                        rec.put("cropsHarvestedCount", 0);
                        rec.put("tradesCompletedCount", 0);
                        rec.put("defensesWonCount", 0);
                        room.villagesDev.put(vid, rec);
                    }
                    if (data.has("villageXp")) {
                        rec.put("progressXp", Math.max(rec.optInt("progressXp", 0), data.optInt("villageXp", 0)));
                    }
                    if (data.has("villageRep")) {
                        rec.put("reputationPoints", Math.max(rec.optInt("reputationPoints", 0), data.optInt("villageRep", 0)));
                    }
                    if ("VILLAGE_REPAIR".equals(eventName) && !data.optString("repairId", "").isEmpty()) {
                        String rid = data.optString("repairId");
                        JSONArray arr = rec.optJSONArray("completedRepairIds");
                        if (arr != null) {
                            boolean found = false;
                            for (int i = 0; i < arr.length(); i++) {
                                if (rid.equals(arr.optString(i))) { found = true; break; }
                            }
                            if (!found) arr.put(rid);
                        }
                    }
                    if ("VILLAGE_PROJECT".equals(eventName) && !data.optString("projectId", "").isEmpty()) {
                        String pid = data.optString("projectId");
                        JSONArray arr = rec.optJSONArray("completedProjectIds");
                        if (arr != null) {
                            boolean found = false;
                            for (int i = 0; i < arr.length(); i++) {
                                if (pid.equals(arr.optString(i))) { found = true; break; }
                            }
                            if (!found) arr.put(pid);
                        }
                    }
                    if ("VILLAGE_DEFENSE_WON".equals(eventName) && data.has("defensesWonCount")) {
                        rec.put("defensesWonCount", Math.max(rec.optInt("defensesWonCount", 0), data.optInt("defensesWonCount", 0)));
                    }
                    break;
                }
                case "ANIMAL_CLAIM":
                case "ANIMAL_FEED": {
                    String aid = data.optString("animalId", "");
                    if (!aid.isEmpty()) {
                        upsertLanTamedAnimal(aid, data, playerId);
                    }
                    break;
                }
                case "ANIMAL_MOUNT_LOCK": {
                    String aid = data.optString("animalId", "");
                    if (!aid.isEmpty()) {
                        JSONObject rec = upsertLanTamedAnimal(aid, data, playerId);
                        if (rec != null) {
                            rec.put("riderPlayerId", data.optBoolean("locked", false) ? playerId : JSONObject.NULL);
                        }
                    }
                    break;
                }
                case "ANIMAL_LEASH_LOCK": {
                    String aid = data.optString("animalId", "");
                    if (!aid.isEmpty()) {
                        JSONObject rec = upsertLanTamedAnimal(aid, data, playerId);
                        boolean locked = data.optBoolean("locked", false);
                        if (rec != null) {
                            rec.put("leaderPlayerId", locked ? playerId : JSONObject.NULL);
                            if (locked) rec.put("hasHalter", true);
                        }
                        if (locked) {
                            String leashId = data.optString("leashId", "").trim();
                            if (leashId.isEmpty()) leashId = "leash_" + now + "_" + aid;
                            if (leashId.length() > 64) leashId = leashId.substring(0, 64);
                            JSONObject leash = new JSONObject();
                            leash.put("leashId", leashId);
                            leash.put("animalId", aid);
                            leash.put("sourceType", "PLAYER");
                            leash.put("sourceEntityId", playerId);
                            JSONObject ap = new JSONObject();
                            ap.put("x", 0.0);
                            ap.put("y", 0.0);
                            ap.put("z", 0.0);
                            leash.put("attachmentPoint", ap);
                            leash.put("ropeLength", 6.5);
                            leash.put("ownerPlayerId", playerId);
                            leash.put("createdAt", now);
                            leash.put("anchorLabel", "Player Hand");
                            leash.put("anchorLabelAr", "يد اللاعب");
                            room.activeLeashes.put(aid, leash);
                        } else {
                            room.activeLeashes.remove(aid);
                        }
                    }
                    break;
                }
                case "ANIMAL_TETHER_ANCHOR": {
                    String aid = data.optString("animalId", "").trim();
                    if (aid.length() > 64) aid = aid.substring(0, 64);
                    String anchorId = data.optString("sourceEntityId", "").trim();
                    if (anchorId.length() > 80) anchorId = anchorId.substring(0, 80);
                    if (aid.isEmpty() || anchorId.isEmpty()) break;
                    String rawType = data.optString("sourceType", "TREE");
                    String sourceType = ("POST".equals(rawType) || "FENCE".equals(rawType) || "OTHER_VALID_WORLD_ANCHOR".equals(rawType))
                            ? rawType
                            : "TREE";
                    JSONObject rec = upsertLanTamedAnimal(aid, data, playerId);
                    if (rec != null) {
                        rec.put("leaderPlayerId", JSONObject.NULL);
                        rec.put("hasHalter", true);
                    }
                    String leashId = data.optString("leashId", "").trim();
                    if (leashId.isEmpty()) leashId = "tether_" + now + "_" + aid;
                    if (leashId.length() > 64) leashId = leashId.substring(0, 64);
                    JSONObject leash = new JSONObject();
                    leash.put("leashId", leashId);
                    leash.put("animalId", aid);
                    leash.put("sourceType", sourceType);
                    leash.put("sourceEntityId", anchorId);
                    JSONObject ap = new JSONObject();
                    double ax = data.optDouble("attachX", 0.0);
                    double ay = data.optDouble("attachY", 0.0);
                    double az = data.optDouble("attachZ", 0.0);
                    double nx = data.optDouble("normalX", 0.0);
                    double nz = data.optDouble("normalZ", 0.0);
                    ap.put("x", Double.isFinite(ax) ? ax : 0.0);
                    ap.put("y", Double.isFinite(ay) ? ay : 0.0);
                    ap.put("z", Double.isFinite(az) ? az : 0.0);
                    ap.put("normalX", Double.isFinite(nx) ? nx : 0.0);
                    ap.put("normalZ", Double.isFinite(nz) ? nz : 0.0);
                    leash.put("attachmentPoint", ap);
                    double ropeLen = data.optDouble("ropeLength", 6.5);
                    leash.put("ropeLength", Double.isFinite(ropeLen) ? ropeLen : 6.5);
                    leash.put("ownerPlayerId", playerId);
                    leash.put("createdAt", now);
                    double aRad = data.optDouble("anchorRadius", 0.25);
                    leash.put("anchorRadius", Double.isFinite(aRad) ? aRad : 0.25);
                    leash.put("anchorLabel", data.optString("anchorLabel", "Anchor"));
                    leash.put("anchorLabelAr", data.optString("anchorLabelAr", "مرساة"));
                    room.activeLeashes.put(aid, leash);
                    break;
                }
                case "ANIMAL_UNLEASH_ONE": {
                    String aid = data.optString("animalId", "").trim();
                    if (aid.length() > 64) aid = aid.substring(0, 64);
                    if (aid.isEmpty()) break;
                    JSONObject existing = room.activeLeashes.get(aid);
                    if (existing != null) {
                        if ("PLAYER".equals(existing.optString("sourceType", ""))
                                && !playerId.equals(existing.optString("sourceEntityId", ""))) {
                            break;
                        }
                        room.activeLeashes.remove(aid);
                    }
                    JSONObject rec = room.tamedAnimals.get(aid);
                    if (rec != null) {
                        String curLeader = optNullableString(rec, "leaderPlayerId");
                        if (curLeader == null || playerId.equals(curLeader)) {
                            rec.put("leaderPlayerId", JSONObject.NULL);
                        }
                    }
                    break;
                }
                case "ANIMAL_RELEASE_ALL": {
                    Iterator<Map.Entry<String, JSONObject>> it = room.activeLeashes.entrySet().iterator();
                    while (it.hasNext()) {
                        Map.Entry<String, JSONObject> entry = it.next();
                        JSONObject l = entry.getValue();
                        if (l != null && "PLAYER".equals(l.optString("sourceType", ""))
                                && playerId.equals(l.optString("sourceEntityId", ""))) {
                            String aid = entry.getKey();
                            it.remove();
                            JSONObject rec = room.tamedAnimals.get(aid);
                            if (rec != null && playerId.equals(optNullableString(rec, "leaderPlayerId"))) {
                                rec.put("leaderPlayerId", JSONObject.NULL);
                            }
                        }
                    }
                    break;
                }
                case "TETHER_POST_PLACE": {
                    String postId = data.optString("postId", "").trim();
                    if (postId.length() > 64) postId = postId.substring(0, 64);
                    if (postId.isEmpty()) break;
                    int maxAnimals = Math.max(1, Math.min(8, data.optInt("maxAnimals", 4)));
                    JSONObject post = new JSONObject();
                    post.put("postId", postId);
                    double px = data.optDouble("x", 0.0);
                    double py = data.optDouble("y", 0.0);
                    double pz = data.optDouble("z", 0.0);
                    double pyaw = data.optDouble("yaw", 0.0);
                    post.put("x", Double.isFinite(px) ? px : 0.0);
                    post.put("y", Double.isFinite(py) ? py : 0.0);
                    post.put("z", Double.isFinite(pz) ? pz : 0.0);
                    post.put("yaw", Double.isFinite(pyaw) ? pyaw : 0.0);
                    post.put("ownerPlayerId", playerId);
                    post.put("maxAnimals", maxAnimals);
                    post.put("createdAt", now);
                    room.tetherPosts.put(postId, post);
                    break;
                }
                case "TETHER_POST_REMOVE": {
                    String postId = data.optString("postId", "").trim();
                    if (postId.length() > 64) postId = postId.substring(0, 64);
                    if (postId.isEmpty()) break;
                    if (room.tetherPosts.remove(postId) != null) {
                        Iterator<Map.Entry<String, JSONObject>> it = room.activeLeashes.entrySet().iterator();
                        while (it.hasNext()) {
                            JSONObject l = it.next().getValue();
                            if (l != null && "POST".equals(l.optString("sourceType", ""))
                                    && postId.equals(l.optString("sourceEntityId", ""))) {
                                it.remove();
                            }
                        }
                    }
                    break;
                }
                case "ANIMAL_EQUIP_GEAR": {
                    String aid = data.optString("animalId", "");
                    if (!aid.isEmpty()) {
                        JSONObject rec = upsertLanTamedAnimal(aid, data, playerId);
                        if (rec != null) {
                            String gearType = data.optString("gearType", "");
                            if ("saddle".equals(gearType) || data.optBoolean("hasSaddle", false)) {
                                rec.put("hasSaddle", true);
                            }
                            if ("saddlebags".equals(gearType) || data.optBoolean("hasSaddlebags", false)) {
                                rec.put("hasSaddlebags", true);
                                JSONArray inv = rec.optJSONArray("packInventory");
                                if (inv == null || inv.length() == 0) {
                                    inv = new JSONArray();
                                    for (int i = 0; i < 8; i++) inv.put(JSONObject.NULL);
                                    rec.put("packInventory", inv);
                                }
                            }
                        }
                    }
                    break;
                }
                case "CART_DEPLOY": {
                    String cid = data.optString("cartId", "");
                    if (!cid.isEmpty()) {
                        String rawSize = data.optString("sizeClass", "small");
                        String sizeClass = ("medium".equals(rawSize) || "large".equals(rawSize)) ? rawSize : "small";
                        int slotCount = "large".equals(sizeClass) ? 24 : ("medium".equals(sizeClass) ? 16 : 8);
                        JSONObject cart = new JSONObject();
                        cart.put("id", cid);
                        cart.put("sizeClass", sizeClass);
                        cart.put("x", data.optDouble("x", 0.0));
                        cart.put("y", data.optDouble("y", 0.0));
                        cart.put("z", data.optDouble("z", 0.0));
                        cart.put("yaw", data.optDouble("yaw", 0.0));
                        cart.put("ownerPlayerId", playerId);
                        cart.put("driverPlayerId", JSONObject.NULL);
                        cart.put("capacity", getLanCartSeatCapacity());
                        cart.put("passengerPlayerIds", new JSONArray());
                        cart.put("seatAssignments", new JSONArray());
                        cart.put("hitchedAnimalIds", new JSONArray());
                        JSONArray inv = new JSONArray();
                        for (int i = 0; i < slotCount; i++) inv.put(JSONObject.NULL);
                        cart.put("inventory", inv);
                        room.carts.put(cid, cart);
                    }
                    break;
                }
                case "CART_PACK": {
                    String cid = data.optString("cartId", "");
                    if (!cid.isEmpty()) {
                        for (JSONObject animal : room.tamedAnimals.values()) {
                            if (cid.equals(optNullableString(animal, "cartId"))) {
                                animal.put("cartId", JSONObject.NULL);
                                animal.put("hasHarness", false);
                            }
                        }
                        room.carts.remove(cid);
                    }
                    break;
                }
                case "CART_HITCH": {
                    String cid = data.optString("cartId", "");
                    String aid = data.optString("animalId", "");
                    JSONObject cart = cid.isEmpty() ? null : room.carts.get(cid);
                    if (cart != null && !aid.isEmpty()) {
                        JSONArray hitchedArr = cart.optJSONArray("hitchedAnimalIds");
                        if (hitchedArr == null) {
                            hitchedArr = new JSONArray();
                            cart.put("hitchedAnimalIds", hitchedArr);
                        }
                        if (data.optBoolean("hitched", false)) {
                            JSONObject animal = upsertLanTamedAnimal(aid, data, playerId);
                            boolean already = false;
                            for (int i = 0; i < hitchedArr.length(); i++) {
                                if (aid.equals(hitchedArr.optString(i, ""))) {
                                    already = true;
                                    break;
                                }
                            }
                            if (!already) hitchedArr.put(aid);
                            if (animal != null) {
                                animal.put("cartId", cid);
                                animal.put("hasHarness", true);
                                animal.put("leaderPlayerId", JSONObject.NULL);
                            }
                            room.activeLeashes.remove(aid);
                        } else {
                            JSONArray nextArr = new JSONArray();
                            for (int i = 0; i < hitchedArr.length(); i++) {
                                String cur = hitchedArr.optString(i, "");
                                if (!cur.isEmpty() && !aid.equals(cur)) nextArr.put(cur);
                            }
                            cart.put("hitchedAnimalIds", nextArr);
                            JSONObject animal = room.tamedAnimals.get(aid);
                            if (animal != null) {
                                animal.put("cartId", JSONObject.NULL);
                                animal.put("hasHarness", false);
                            }
                        }
                        if (data.has("x")) cart.put("x", data.optDouble("x", cart.optDouble("x", 0.0)));
                        if (data.has("y")) cart.put("y", data.optDouble("y", cart.optDouble("y", 0.0)));
                        if (data.has("z")) cart.put("z", data.optDouble("z", cart.optDouble("z", 0.0)));
                        if (data.has("yaw")) cart.put("yaw", data.optDouble("yaw", cart.optDouble("yaw", 0.0)));
                    }
                    break;
                }
                case "CART_DRIVER_LOCK":
                    break;
                case "TRANSPORT_CARGO_TRANSFER": {
                    String kind = "cart".equals(data.optString("kind", "")) ? "cart" : "pack_animal";
                    String targetId = data.optString("targetId", "");
                    String direction = "withdraw".equals(data.optString("direction", "")) ? "withdraw" : "deposit";
                    String itemId = data.optString("itemId", "");
                    int count = Math.max(1, Math.min(200, data.optInt("count", 1)));
                    if (targetId.isEmpty() || itemId.isEmpty()) break;
                    JSONArray slots = null;
                    if ("cart".equals(kind)) {
                        JSONObject cart = room.carts.get(targetId);
                        if (cart != null) slots = cart.optJSONArray("inventory");
                    } else {
                        JSONObject animal = room.tamedAnimals.get(targetId);
                        if (animal != null) {
                            slots = animal.optJSONArray("packInventory");
                            if (slots == null || slots.length() == 0) {
                                slots = new JSONArray();
                                for (int i = 0; i < 8; i++) slots.put(JSONObject.NULL);
                                animal.put("packInventory", slots);
                            }
                        }
                    }
                    if (slots == null) break;
                    if ("deposit".equals(direction)) {
                        int existingIdx = -1;
                        int emptyIdx = -1;
                        for (int i = 0; i < slots.length(); i++) {
                            JSONObject s = slots.optJSONObject(i);
                            if (s == null) {
                                if (emptyIdx == -1) emptyIdx = i;
                            } else if (itemId.equals(s.optString("itemId", "")) && s.optInt("quantity", 0) < 99) {
                                existingIdx = i;
                                break;
                            }
                        }
                        if (existingIdx != -1) {
                            JSONObject s = slots.optJSONObject(existingIdx);
                            if (s != null) {
                                s.put("quantity", Math.min(99, s.optInt("quantity", 0) + count));
                            }
                        } else if (emptyIdx != -1) {
                            JSONObject ns = new JSONObject();
                            ns.put("itemId", itemId);
                            ns.put("quantity", count);
                            slots.put(emptyIdx, ns);
                        } else if (slots.length() < 32) {
                            JSONObject ns = new JSONObject();
                            ns.put("itemId", itemId);
                            ns.put("quantity", count);
                            slots.put(ns);
                        }
                    } else {
                        int rem = count;
                        for (int i = 0; i < slots.length() && rem > 0; i++) {
                            JSONObject s = slots.optJSONObject(i);
                            if (s == null || !itemId.equals(s.optString("itemId", ""))) continue;
                            int curQty = s.optInt("quantity", 0);
                            int take = Math.min(curQty, rem);
                            int nextQty = curQty - take;
                            if (nextQty <= 0) {
                                slots.put(i, JSONObject.NULL);
                            } else {
                                s.put("quantity", nextQty);
                            }
                            rem -= take;
                        }
                    }
                    break;
                }
                default:
                    break;
            }
        } catch (Exception ignored) {
        }
    }

    private static String optNullableString(JSONObject obj, String key) {
        if (obj == null || !obj.has(key) || obj.isNull(key)) return null;
        String s = obj.optString(key, "");
        return (s == null || s.isEmpty() || "null".equals(s)) ? null : s;
    }

    private void writeLanAnimalSeats(JSONObject rec, String[] seats) {
        try {
            int cap = seats.length;
            JSONArray list = new JSONArray();
            JSONArray passengers = new JSONArray();
            for (int i = 0; i < cap; i++) {
                String pid = seats[i];
                if (pid == null || pid.isEmpty()) continue;
                String role = i == 0 ? "driver" : "passenger";
                JSONObject entry = new JSONObject();
                entry.put("seatIndex", i);
                entry.put("playerId", pid);
                entry.put("role", role);
                list.put(entry);
                if (i > 0) passengers.put(pid);
            }
            rec.put("capacity", cap);
            rec.put("driverPlayerId", cap > 0 && seats[0] != null ? seats[0] : JSONObject.NULL);
            rec.put("riderPlayerId", cap > 0 && seats[0] != null ? seats[0] : JSONObject.NULL);
            rec.put("passengerPlayerIds", passengers);
            rec.put("seatAssignments", list);
        } catch (Exception ignored) {
        }
    }

    private String[] ensureLanAnimalSeats(JSONObject rec) {
        int cap = getLanAnimalSeatCapacity(rec != null ? rec.optString("species", "") : "");
        String fallbackDriver = optNullableString(rec, "driverPlayerId");
        if (fallbackDriver == null) fallbackDriver = optNullableString(rec, "riderPlayerId");
        String[] seats = normalizeLanSeatArray(
                cap,
                rec != null ? rec.optJSONArray("seatAssignments") : null,
                fallbackDriver,
                rec != null ? rec.optJSONArray("passengerPlayerIds") : null
        );
        if (rec != null) writeLanAnimalSeats(rec, seats);
        return seats;
    }

    private void writeLanCartSeats(JSONObject cart, String[] seats) {
        try {
            int cap = seats.length;
            JSONArray list = new JSONArray();
            JSONArray passengers = new JSONArray();
            for (int i = 0; i < cap; i++) {
                String pid = seats[i];
                if (pid == null || pid.isEmpty()) continue;
                String role = i == 0 ? "driver" : "passenger";
                JSONObject entry = new JSONObject();
                entry.put("seatIndex", i);
                entry.put("playerId", pid);
                entry.put("role", role);
                list.put(entry);
                if (i > 0) passengers.put(pid);
            }
            cart.put("capacity", cap);
            cart.put("driverPlayerId", cap > 0 && seats[0] != null ? seats[0] : JSONObject.NULL);
            cart.put("passengerPlayerIds", passengers);
            cart.put("seatAssignments", list);
        } catch (Exception ignored) {
        }
    }

    private String[] ensureLanCartSeats(JSONObject cart) {
        int cap = getLanCartSeatCapacity();
        String[] seats = normalizeLanSeatArray(
                cap,
                cart != null ? cart.optJSONArray("seatAssignments") : null,
                optNullableString(cart, "driverPlayerId"),
                cart != null ? cart.optJSONArray("passengerPlayerIds") : null
        );
        if (cart != null) writeLanCartSeats(cart, seats);
        return seats;
    }

    private TransportSeatRef resolveLanPlayerTransportSeat(String playerId) {
        if (room == null || playerId == null || playerId.isEmpty()) return null;
        for (JSONObject animal : room.tamedAnimals.values()) {
            String[] seats = ensureLanAnimalSeats(animal);
            for (int i = 0; i < seats.length; i++) {
                if (playerId.equals(seats[i])) {
                    return new TransportSeatRef("animal", animal.optString("id", ""), i, i == 0 ? "driver" : "passenger");
                }
            }
        }
        for (JSONObject cart : room.carts.values()) {
            String[] seats = ensureLanCartSeats(cart);
            for (int i = 0; i < seats.length; i++) {
                if (playerId.equals(seats[i])) {
                    return new TransportSeatRef("cart", cart.optString("id", ""), i, i == 0 ? "driver" : "passenger");
                }
            }
        }
        return null;
    }

    private void sendLanMountRejected(String playerId, String targetKind, String targetId, String reason, int capacity, int occupiedCount) {
        try {
            JSONObject rejData = new JSONObject();
            rejData.put("targetKind", targetKind);
            rejData.put("targetId", targetId != null ? targetId : "");
            rejData.put("reason", reason);
            rejData.put("capacity", capacity);
            rejData.put("occupiedCount", occupiedCount);
            JSONObject env = new JSONObject();
            env.put("event", "MOUNT_REJECTED");
            env.put("data", rejData);
            env.put("actorId", "server");
            env.put("serverTimestamp", System.currentTimeMillis());
            sendTo(playerId, "GAME_EVENT", env);
        } catch (Exception ignored) {
        }
    }

    private boolean releasePlayerTransportLocks(String playerId) {
        return releasePlayerTransportLocks(playerId, true);
    }

    private boolean releasePlayerTransportLocks(String playerId, boolean broadcastEvents) {
        if (room == null || playerId == null || playerId.isEmpty()) return false;
        long now = System.currentTimeMillis();
        boolean changed = false;
        try {
            for (JSONObject animal : room.tamedAnimals.values()) {
                String[] seats = ensureLanAnimalSeats(animal);
                int prevIdx = -1;
                for (int i = 0; i < seats.length; i++) {
                    if (playerId.equals(seats[i])) {
                        prevIdx = i;
                        break;
                    }
                }
                if (prevIdx != -1) {
                    seats[prevIdx] = null;
                    String promotedDriverId = null;
                    if (prevIdx == 0) {
                        for (int i = 1; i < seats.length; i++) {
                            if (seats[i] != null && !seats[i].isEmpty()) {
                                promotedDriverId = seats[i];
                                seats[0] = promotedDriverId;
                                seats[i] = null;
                                break;
                            }
                        }
                    }
                    writeLanAnimalSeats(animal, seats);
                    changed = true;
                    if (broadcastEvents && !sessions.isEmpty()) {
                        JSONObject leftData = new JSONObject();
                        leftData.put("targetKind", "animal");
                        leftData.put("animalId", animal.optString("id", ""));
                        leftData.put("playerId", playerId);
                        leftData.put("seatIndex", prevIdx);
                        leftData.put("capacity", animal.optInt("capacity", seats.length));
                        String curDriver = optNullableString(animal, "driverPlayerId");
                        leftData.put("driverPlayerId", curDriver != null ? curDriver : JSONObject.NULL);
                        JSONArray sa = animal.optJSONArray("seatAssignments");
                        leftData.put("seatAssignmentsJson", sa != null ? sa.toString() : "[]");
                        leftData.put("x", animal.optDouble("x", 0.0));
                        leftData.put("y", animal.optDouble("y", 0.0));
                        leftData.put("z", animal.optDouble("z", 0.0));
                        leftData.put("yaw", animal.optDouble("yaw", 0.0));
                        JSONObject leftEnv = new JSONObject();
                        leftEnv.put("event", "PASSENGER_LEFT");
                        leftEnv.put("data", leftData);
                        leftEnv.put("actorId", playerId);
                        leftEnv.put("serverTimestamp", now);
                        broadcast("GAME_EVENT", playerId, leftEnv, null);
                        if (promotedDriverId != null) {
                            JSONObject dcData = new JSONObject();
                            dcData.put("targetKind", "animal");
                            dcData.put("animalId", animal.optString("id", ""));
                            dcData.put("previousDriverId", playerId);
                            dcData.put("newDriverPlayerId", promotedDriverId);
                            dcData.put("seatIndex", 0);
                            dcData.put("capacity", animal.optInt("capacity", seats.length));
                            dcData.put("seatAssignmentsJson", sa != null ? sa.toString() : "[]");
                            JSONObject dcEnv = new JSONObject();
                            dcEnv.put("event", "DRIVER_CHANGED");
                            dcEnv.put("data", dcData);
                            dcEnv.put("actorId", playerId);
                            dcEnv.put("serverTimestamp", now);
                            broadcast("GAME_EVENT", playerId, dcEnv, null);
                        }
                    }
                }
                if (playerId.equals(optNullableString(animal, "leaderPlayerId"))) {
                    animal.put("leaderPlayerId", JSONObject.NULL);
                    changed = true;
                }
            }
            boolean releasedLeashes = false;
            Iterator<Map.Entry<String, JSONObject>> leashIt = room.activeLeashes.entrySet().iterator();
            while (leashIt.hasNext()) {
                JSONObject l = leashIt.next().getValue();
                if (l != null && "PLAYER".equals(l.optString("sourceType", ""))
                        && playerId.equals(l.optString("sourceEntityId", ""))) {
                    leashIt.remove();
                    releasedLeashes = true;
                    changed = true;
                }
            }
            if (releasedLeashes && broadcastEvents && !sessions.isEmpty()) {
                JSONObject relEnv = new JSONObject();
                relEnv.put("event", "ANIMAL_RELEASE_ALL");
                relEnv.put("data", new JSONObject());
                relEnv.put("actorId", playerId);
                relEnv.put("serverTimestamp", now);
                broadcast("GAME_EVENT", playerId, relEnv, null);
            }
            for (JSONObject cart : room.carts.values()) {
                String[] seats = ensureLanCartSeats(cart);
                int prevIdx = -1;
                for (int i = 0; i < seats.length; i++) {
                    if (playerId.equals(seats[i])) {
                        prevIdx = i;
                        break;
                    }
                }
                if (prevIdx != -1) {
                    seats[prevIdx] = null;
                    String promotedDriverId = null;
                    if (prevIdx == 0) {
                        for (int i = 1; i < seats.length; i++) {
                            if (seats[i] != null && !seats[i].isEmpty()) {
                                promotedDriverId = seats[i];
                                seats[0] = promotedDriverId;
                                seats[i] = null;
                                break;
                            }
                        }
                    }
                    writeLanCartSeats(cart, seats);
                    changed = true;
                    if (broadcastEvents && !sessions.isEmpty()) {
                        JSONObject exitedData = new JSONObject();
                        exitedData.put("targetKind", "cart");
                        exitedData.put("cartId", cart.optString("id", ""));
                        exitedData.put("playerId", playerId);
                        exitedData.put("seatIndex", prevIdx);
                        exitedData.put("capacity", cart.optInt("capacity", seats.length));
                        String curDriver = optNullableString(cart, "driverPlayerId");
                        exitedData.put("driverPlayerId", curDriver != null ? curDriver : JSONObject.NULL);
                        JSONArray sa = cart.optJSONArray("seatAssignments");
                        exitedData.put("seatAssignmentsJson", sa != null ? sa.toString() : "[]");
                        exitedData.put("x", cart.optDouble("x", 0.0));
                        exitedData.put("y", cart.optDouble("y", 0.0));
                        exitedData.put("z", cart.optDouble("z", 0.0));
                        exitedData.put("yaw", cart.optDouble("yaw", 0.0));
                        JSONObject exitedEnv = new JSONObject();
                        exitedEnv.put("event", "CART_EXITED");
                        exitedEnv.put("data", exitedData);
                        exitedEnv.put("actorId", playerId);
                        exitedEnv.put("serverTimestamp", now);
                        broadcast("GAME_EVENT", playerId, exitedEnv, null);
                        if (promotedDriverId != null) {
                            JSONObject dcData = new JSONObject();
                            dcData.put("targetKind", "cart");
                            dcData.put("cartId", cart.optString("id", ""));
                            dcData.put("previousDriverId", playerId);
                            dcData.put("newDriverPlayerId", promotedDriverId);
                            dcData.put("seatIndex", 0);
                            dcData.put("capacity", cart.optInt("capacity", seats.length));
                            dcData.put("seatAssignmentsJson", sa != null ? sa.toString() : "[]");
                            JSONObject dcEnv = new JSONObject();
                            dcEnv.put("event", "CART_DRIVER_CHANGED");
                            dcEnv.put("data", dcData);
                            dcEnv.put("actorId", playerId);
                            dcEnv.put("serverTimestamp", now);
                            broadcast("GAME_EVENT", playerId, dcEnv, null);
                        }
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return changed;
    }

    private JSONObject upsertLanTamedAnimal(String animalId, JSONObject data, String defaultOwnerId) {
        if (room == null || animalId == null || animalId.isEmpty()) return null;
        try {
            JSONObject existing = room.tamedAnimals.get(animalId);
            String species = data.optString("species", "");
            if (species.isEmpty() && existing != null) {
                species = existing.optString("species", "");
            }
            if (species.isEmpty()) return null;
            if (species.length() > 48) species = species.substring(0, 48);
            int cap = getLanAnimalSeatCapacity(species);
            JSONObject rec = existing;
            if (rec == null) {
                rec = new JSONObject();
                rec.put("id", animalId);
                rec.put("species", species);
                rec.put("x", 0.0);
                rec.put("y", 0.0);
                rec.put("z", 0.0);
                rec.put("yaw", 0.0);
                rec.put("variant", data.optInt("variant", 0));
                rec.put("hp", Math.max(1, data.optInt("hp", 60)));
                rec.put("ownershipState", data.optString("ownershipState", "tamed"));
                String ownerFromData = optNullableString(data, "ownerPlayerId");
                rec.put("ownerPlayerId", ownerFromData != null ? ownerFromData : (defaultOwnerId != null ? defaultOwnerId : JSONObject.NULL));
                rec.put("capacity", cap);
                rec.put("driverPlayerId", JSONObject.NULL);
                rec.put("riderPlayerId", JSONObject.NULL);
                rec.put("passengerPlayerIds", new JSONArray());
                rec.put("seatAssignments", new JSONArray());
                rec.put("leaderPlayerId", JSONObject.NULL);
                rec.put("cartId", JSONObject.NULL);
                rec.put("ageStage", "young".equals(data.optString("ageStage", "")) ? "young" : "adult");
                rec.put("gender", "female".equals(data.optString("gender", "")) ? "female" : "male");
                rec.put("maturityProgressHours", data.optDouble("maturityProgressHours", 0.0));
                rec.put("tameProgress", data.optDouble("tameProgress", 0.0));
                rec.put("hasSaddle", data.optBoolean("hasSaddle", false));
                rec.put("hasSaddlebags", data.optBoolean("hasSaddlebags", false));
                rec.put("hasHalter", data.optBoolean("hasHalter", false));
                rec.put("hasHarness", data.optBoolean("hasHarness", false));
                rec.put("packInventory", new JSONArray());
                room.tamedAnimals.put(animalId, rec);
            }
            if (data.has("x") && !Double.isNaN(data.optDouble("x", Double.NaN))) rec.put("x", data.optDouble("x", 0.0));
            if (data.has("y") && !Double.isNaN(data.optDouble("y", Double.NaN))) rec.put("y", data.optDouble("y", 0.0));
            if (data.has("z") && !Double.isNaN(data.optDouble("z", Double.NaN))) rec.put("z", data.optDouble("z", 0.0));
            if (data.has("yaw") && !Double.isNaN(data.optDouble("yaw", Double.NaN))) rec.put("yaw", data.optDouble("yaw", 0.0));
            if (data.has("hp")) rec.put("hp", Math.max(1, data.optInt("hp", 60)));
            if (data.has("tameProgress")) rec.put("tameProgress", data.optDouble("tameProgress", 0.0));
            String os = data.optString("ownershipState", "");
            if (!os.isEmpty()) rec.put("ownershipState", os);
            if (data.has("ownerPlayerId")) {
                String op = optNullableString(data, "ownerPlayerId");
                rec.put("ownerPlayerId", op != null ? op : JSONObject.NULL);
            }
            if (data.has("hasSaddle")) rec.put("hasSaddle", data.optBoolean("hasSaddle", false));
            if (data.has("hasSaddlebags")) rec.put("hasSaddlebags", data.optBoolean("hasSaddlebags", false));
            if (data.has("hasHalter")) rec.put("hasHalter", data.optBoolean("hasHalter", false));
            if (data.has("hasHarness")) rec.put("hasHarness", data.optBoolean("hasHarness", false));
            if (data.has("customName")) {
                if (data.isNull("customName")) {
                    rec.remove("customName");
                } else {
                    String cleanedName = sanitizeAndValidateAnimalName(data.optString("customName", ""));
                    if (cleanedName != null) {
                        rec.put("customName", cleanedName);
                    } else {
                        rec.remove("customName");
                    }
                }
            }
            if (data.has("companionCommand") && !data.isNull("companionCommand")) {
                String cc = data.optString("companionCommand", "");
                if (!cc.isEmpty()) rec.put("companionCommand", cc.length() > 24 ? cc.substring(0, 24) : cc);
            }
            if (data.has("priorCompanionCommand") && !data.isNull("priorCompanionCommand")) {
                String pcc = data.optString("priorCompanionCommand", "");
                if (!pcc.isEmpty()) rec.put("priorCompanionCommand", pcc.length() > 24 ? pcc.substring(0, 24) : pcc);
            }
            if (data.has("guardTargetAnimalId")) {
                if (data.isNull("guardTargetAnimalId")) {
                    rec.put("guardTargetAnimalId", JSONObject.NULL);
                } else {
                    String gt = data.optString("guardTargetAnimalId", "");
                    rec.put("guardTargetAnimalId", gt.length() > 64 ? gt.substring(0, 64) : gt);
                }
            }
            ensureLanAnimalSeats(rec);
            return rec;
        } catch (Exception ignored) {
            return null;
        }
    }

    private void startDiscoveryResponder() {
        executor.execute(() -> {
            try {
                DatagramSocket ds = new DatagramSocket(null);
                ds.setReuseAddress(true);
                ds.bind(new InetSocketAddress("0.0.0.0", DISCOVERY_PORT));
                ds.setBroadcast(true);
                discoverySocket = ds;

                byte[] buf = new byte[512];
                while (running && !ds.isClosed()) {
                    DatagramPacket pkt = new DatagramPacket(buf, buf.length);
                    ds.receive(pkt);
                    String text = new String(pkt.getData(), 0, pkt.getLength(), StandardCharsets.UTF_8).trim();
                    if (!text.startsWith(DISCOVERY_MAGIC + ":DISCOVER")) continue;
                    JSONObject announce;
                    synchronized (roomLock) {
                        if (room == null) continue;
                        announce = new JSONObject();
                        announce.put("magic", DISCOVERY_MAGIC);
                        announce.put("type", "ANNOUNCE");
                        announce.put("ip", getPrimaryLanIp());
                        announce.put("port", listenPort);
                        announce.put("roomId", room.roomId);
                        announce.put("roomCode", room.roomCode);
                        announce.put("roomName", room.roomName);
                        announce.put("gameVersion", room.gameVersion);
                        announce.put("hostName", room.hostName);
                        announce.put("worldName", room.worldName);
                        announce.put("worldType", room.worldType);
                        announce.put("difficulty", room.difficulty);
                        announce.put("playerCount", room.players.size());
                        announce.put("maxPlayers", MAX_LAN_PLAYERS);
                        announce.put("status", room.status);
                    }
                    byte[] resp = announce.toString().getBytes(StandardCharsets.UTF_8);
                    ds.send(new DatagramPacket(resp, resp.length, pkt.getAddress(), pkt.getPort()));
                }
            } catch (Exception ignored) {
            }
        });
    }

    private void handleClientSocket(Socket socket) {
        try {
            socket.setTcpNoDelay(true);
            BufferedInputStream in = new BufferedInputStream(socket.getInputStream());
            OutputStream out = socket.getOutputStream();

            String requestLine = readLine(in);
            if (requestLine == null || requestLine.isEmpty()) {
                socket.close();
                return;
            }
            String[] parts = requestLine.split(" ");
            if (parts.length < 2) {
                socket.close();
                return;
            }
            String method = parts[0].trim();
            String rawTarget = parts[1].trim();

            Map<String, String> headers = new HashMap<>();
            String line;
            while ((line = readLine(in)) != null && !line.isEmpty()) {
                int idx = line.indexOf(':');
                if (idx > 0) {
                    headers.put(line.substring(0, idx).trim().toLowerCase(), line.substring(idx + 1).trim());
                }
            }

            String path = rawTarget;
            String query = "";
            int qIdx = rawTarget.indexOf('?');
            if (qIdx >= 0) {
                path = rawTarget.substring(0, qIdx);
                query = rawTarget.substring(qIdx + 1);
            }
            Map<String, String> queryParams = parseQuery(query);

            if ("websocket".equalsIgnoreCase(headers.get("upgrade")) && "/api/multiplayer/ws".equals(path)) {
                handleWebSocketUpgrade(socket, in, out, headers, queryParams);
                return;
            }

            if ("OPTIONS".equalsIgnoreCase(method)) {
                sendHttp(out, 204, "");
                socket.close();
                return;
            }

            int contentLength = 0;
            if (headers.containsKey("content-length")) {
                try {
                    contentLength = Math.max(0, Integer.parseInt(headers.get("content-length")));
                } catch (Exception ignored) {
                }
            }
            if (contentLength > MAX_HTTP_BODY_BYTES) {
                sendHttp(out, 413, "{\"ok\":false,\"error\":\"PAYLOAD_TOO_LARGE\",\"message\":\"Request body too large.\"}");
                socket.close();
                return;
            }
            byte[] bodyBytes = new byte[contentLength];
            int readTotal = 0;
            while (readTotal < contentLength) {
                int n = in.read(bodyBytes, readTotal, contentLength - readTotal);
                if (n < 0) break;
                readTotal += n;
            }
            String bodyStr = new String(bodyBytes, 0, readTotal, StandardCharsets.UTF_8).trim();
            JSONObject bodyJson = bodyStr.isEmpty() ? new JSONObject() : new JSONObject(bodyStr);

            if ("GET".equalsIgnoreCase(method) && "/health".equals(path)) {
                JSONObject res = new JSONObject();
                res.put("ok", true);
                res.put("service", "world-of-adventure-lan");
                res.put("mode", "offline-lan");
                res.put("maxPlayers", MAX_LAN_PLAYERS);
                synchronized (roomLock) {
                    res.put("gameVersion", room != null ? room.gameVersion : getHostGameVersion());
                    res.put("playerCount", room != null ? room.players.size() : 0);
                    res.put("roomCode", room != null ? room.roomCode : JSONObject.NULL);
                    res.put("roomName", room != null ? room.roomName : JSONObject.NULL);
                    res.put("hostName", room != null ? room.hostName : JSONObject.NULL);
                    res.put("status", room != null ? room.status : "idle");
                }
                sendHttp(out, 200, res.toString());
            } else if ("GET".equalsIgnoreCase(method) && "/api/multiplayer/rooms".equals(path)) {
                JSONObject res = new JSONObject();
                res.put("ok", true);
                JSONArray arr = new JSONArray();
                synchronized (roomLock) {
                    if (room != null) arr.put(buildRoomSnapshot());
                }
                res.put("rooms", arr);
                sendHttp(out, 200, res.toString());
            } else if ("GET".equalsIgnoreCase(method) && "/api/multiplayer/rooms/verify".equals(path)) {
                String codeOrId = queryParams.getOrDefault("codeOrId", "").trim();
                boolean hasGameVersionParam = queryParams.containsKey("gameVersion");
                String reqGameVersion = queryParams.getOrDefault("gameVersion", "");
                synchronized (roomLock) {
                    if (room == null) {
                        sendHttp(out, 404, "{\"ok\":false,\"error\":\"ROOM_NOT_FOUND\",\"message\":\"LAN game not found.\"}");
                    } else if (!codeOrId.isEmpty()
                            && !codeOrId.equalsIgnoreCase(room.roomCode)
                            && !codeOrId.equals(room.roomId)) {
                        sendHttp(out, 404, "{\"ok\":false,\"error\":\"ROOM_NOT_FOUND\",\"message\":\"Invalid LAN code.\"}");
                    } else if (room.players.size() >= MAX_LAN_PLAYERS) {
                        sendHttp(out, 409, "{\"ok\":false,\"error\":\"ROOM_FULL\",\"message\":\"LAN GAME FULL (4 / 4 players).\"}");
                    } else if (hasGameVersionParam && !isExactGameVersionMatch(reqGameVersion, room.gameVersion)) {
                        sendHttp(out, 409, buildVersionMismatchJson(reqGameVersion, room.gameVersion).toString());
                    } else {
                        JSONObject res = new JSONObject();
                        res.put("ok", true);
                        res.put("room", buildRoomSnapshot());
                        sendHttp(out, 200, res.toString());
                    }
                }
            } else if ("POST".equalsIgnoreCase(method) && "/api/multiplayer/rooms".equals(path)) {
                JSONObject created = initRoom(bodyJson);
                int status = created.optInt("_status", 200);
                created.remove("_status");
                sendHttp(out, status, created.toString());
            } else if ("POST".equalsIgnoreCase(method) && "/api/multiplayer/rooms/join".equals(path)) {
                JSONObject joinRes = joinPlayer(bodyJson);
                int status = joinRes.optInt("_status", 200);
                joinRes.remove("_status");
                sendHttp(out, status, joinRes.toString());
            } else {
                sendHttp(out, 404, "{\"ok\":false,\"error\":\"NOT_FOUND\"}");
            }
            socket.close();
        } catch (Exception ignored) {
            try {
                socket.close();
            } catch (Exception ignoredClose) {
            }
        }
    }

    private void handleWebSocketUpgrade(
            Socket socket,
            BufferedInputStream in,
            OutputStream out,
            Map<String, String> headers,
            Map<String, String> queryParams
    ) throws Exception {
        String roomId = queryParams.getOrDefault("roomId", "");
        String playerId = queryParams.getOrDefault("playerId", "");
        String token = queryParams.getOrDefault("token", "");
        String clientVersion = queryParams.getOrDefault("gameVersion", "");
        String wsKey = headers.get("sec-websocket-key");

        PlayerSession session = sessions.get(playerId);
        boolean valid;
        boolean versionMatches;
        String roomVersion = null;
        synchronized (roomLock) {
            valid = room != null && room.roomId.equals(roomId) && session != null && session.token.equals(token) && wsKey != null;
            roomVersion = room != null ? room.gameVersion : null;
            versionMatches = room != null && isExactGameVersionMatch(clientVersion, room.gameVersion);
        }
        if (!valid) {
            sendHttp(out, 403, "{\"ok\":false,\"error\":\"FORBIDDEN\"}");
            socket.close();
            return;
        }
        if (!versionMatches) {
            sendHttp(out, 409, buildVersionMismatchJson(clientVersion, roomVersion).toString());
            socket.close();
            return;
        }

        MessageDigest sha1 = MessageDigest.getInstance("SHA-1");
        byte[] digest = sha1.digest((wsKey + WS_GUID).getBytes(StandardCharsets.UTF_8));
        String accept = Base64.encodeToString(digest, Base64.NO_WRAP);

        String handshake =
                "HTTP/1.1 101 Switching Protocols\r\n" +
                "Upgrade: websocket\r\n" +
                "Connection: Upgrade\r\n" +
                "Sec-WebSocket-Accept: " + accept + "\r\n\r\n";
        out.write(handshake.getBytes(StandardCharsets.UTF_8));
        out.flush();

        session.socket = socket;
        session.out = out;
        session.open = true;

        try {
            while (running && session.open && !socket.isClosed()) {
                int b0 = in.read();
                int b1 = in.read();
                if (b0 < 0 || b1 < 0) break;
                int opcode = b0 & 0x0F;
                boolean masked = (b1 & 0x80) != 0;
                long len = b1 & 0x7F;
                if (len == 126) {
                    int h = in.read();
                    int l = in.read();
                    if (h < 0 || l < 0) break;
                    len = ((h & 0xFF) << 8) | (l & 0xFF);
                } else if (len == 127) {
                    len = 0;
                    for (int i = 0; i < 8; i++) {
                        int b = in.read();
                        if (b < 0) {
                            len = -1;
                            break;
                        }
                        len = (len << 8) | (b & 0xFF);
                    }
                    if (len < 0) break;
                }
                if (len > 65536) break;
                byte[] mask = new byte[4];
                if (masked) {
                    if (!readFully(in, mask)) break;
                }
                byte[] payload = new byte[(int) len];
                if (len > 0 && !readFully(in, payload)) break;
                if (masked) {
                    for (int i = 0; i < payload.length; i++) {
                        payload[i] = (byte) (payload[i] ^ mask[i & 3]);
                    }
                }
                if (opcode == 0x8) {
                    break;
                } else if (opcode == 0x9) {
                    synchronized (session) {
                        writeWsFrame(out, 0xA, payload);
                    }
                } else if (opcode == 0x1) {
                    String text = new String(payload, StandardCharsets.UTF_8);
                    handleWsMessage(playerId, text);
                }
            }
        } catch (Exception ignored) {
        } finally {
            removePlayer(playerId, "disconnected");
        }
    }

    private JSONObject initRoom(JSONObject options) throws Exception {
        synchronized (roomLock) {
            RoomRecord r = new RoomRecord();
            r.roomId = randomId("lan", 9);
            r.roomCode = generateLanCode();
            r.gameVersion = getHostGameVersion();
            r.hostName = sanitizeText(options.optString("playerName", "Host"), 24, "Host");
            r.roomName = sanitizeText(options.optString("roomName", "World of Adventure LAN"), 36, "World of Adventure LAN");
            r.worldName = sanitizeText(options.optString("worldName", r.roomName), 36, r.roomName);
            String rawWt = options.optString("worldType", "normal");
            if ("creative".equals(rawWt) || "survival".equals(rawWt) || "adventure".equals(rawWt)) {
                r.worldType = rawWt;
            } else {
                r.worldType = "normal";
            }
            String diff = options.optString("difficulty", "normal");
            r.difficulty = ("easy".equals(diff) || "hard".equals(diff)) ? diff : "normal";
            int optSeed = options.optInt("seed", -1);
            r.seed = (options.has("seed") && optSeed > 0) ? optSeed : (100000 + rng.nextInt(899999));
            r.hostId = randomId("pl", 8);
            r.status = "waiting";
            r.createdAt = System.currentTimeMillis();

            JSONObject optTime = options.optJSONObject("worldTime");
            r.worldTime = new JSONObject();
            double initHours = optTime != null ? optTime.optDouble("worldHours", 8.5) : 8.5;
            if (Double.isNaN(initHours) || Double.isInfinite(initHours)) initHours = 8.5;
            initHours = ((initHours % 24.0) + 24.0) % 24.0;
            r.worldTime.put("worldHours", initHours);
            r.worldTime.put("dayCount", Math.max(1, optTime != null ? optTime.optInt("dayCount", 1) : 1));
            double fullDay = optTime != null ? optTime.optDouble("fullDayDurationSeconds", 360.0) : 360.0;
            r.worldTime.put("fullDayDurationSeconds", fullDay > 0 ? fullDay : 360.0);
            r.worldTime.put("timeScale", optTime != null ? optTime.optDouble("timeScale", 1.0) : 1.0);
            r.worldTime.put("paused", optTime != null && optTime.optBoolean("paused", false));
            r.worldTime.put("anchorServerMs", r.createdAt);

            JSONObject optWeather = options.optJSONObject("worldWeather");
            String initWeather = (optWeather != null && VALID_WEATHER_STATES.contains(optWeather.optString("currentState", "clear")))
                    ? optWeather.optString("currentState", "clear")
                    : "clear";
            String targetWeather = (optWeather != null && VALID_WEATHER_STATES.contains(optWeather.optString("targetState", initWeather)))
                    ? optWeather.optString("targetState", initWeather)
                    : initWeather;
            r.worldWeather = new JSONObject();
            r.worldWeather.put("currentState", initWeather);
            r.worldWeather.put("targetState", targetWeather);
            r.worldWeather.put("intensity", optWeather != null ? optWeather.optDouble("intensity", 0.0) : 0.0);
            r.worldWeather.put("dynamicEnabled", optWeather == null || optWeather.optBoolean("dynamicEnabled", true));
            r.worldWeather.put("transitionDurationSeconds", optWeather != null ? optWeather.optDouble("transitionDurationSeconds", 14.0) : 14.0);
            r.worldWeather.put("startMs", r.createdAt);
            r.worldWeather.put("durationMs", 240000);
            r.worldWeather.put("endMs", r.createdAt + 240000);

            r.discoveredLandmarks.add("spawn-glade");
            JSONObject savedState = options.optJSONObject("savedWorldState");
            if (savedState != null) {
                JSONArray ch = savedState.optJSONArray("openedChests");
                if (ch != null) for (int i = 0; i < ch.length(); i++) {
                    String id = ch.optString(i, "");
                    if (!id.isEmpty()) r.openedChests.add(id);
                }
                JSONArray pk = savedState.optJSONArray("collectedPickups");
                if (pk != null) for (int i = 0; i < pk.length(); i++) {
                    String id = pk.optString(i, "");
                    if (!id.isEmpty()) r.collectedPickups.add(id);
                }
                JSONArray dp = savedState.optJSONArray("depletedResources");
                if (dp != null) for (int i = 0; i < dp.length(); i++) {
                    JSONObject obj = dp.optJSONObject(i);
                    if (obj != null && !obj.optString("id", "").isEmpty()) {
                        r.depletedResources.put(obj.optString("id"), new JSONObject(obj.toString()));
                    }
                }
                JSONArray dr = savedState.optJSONArray("doors");
                if (dr != null) for (int i = 0; i < dr.length(); i++) {
                    JSONObject obj = dr.optJSONObject(i);
                    if (obj != null && !obj.optString("id", "").isEmpty()) {
                        r.doors.put(obj.optString("id"), obj.optBoolean("isOpen", false));
                    }
                }
                JSONArray bd = savedState.optJSONArray("placedBeds");
                if (bd != null) for (int i = 0; i < bd.length(); i++) {
                    JSONObject obj = bd.optJSONObject(i);
                    if (obj != null && !obj.optString("id", "").isEmpty()) {
                        r.placedBeds.put(obj.optString("id"), new JSONObject(obj.toString()));
                    }
                }
                JSONArray st = savedState.optJSONArray("placedStations");
                if (st != null) for (int i = 0; i < st.length(); i++) {
                    JSONObject obj = st.optJSONObject(i);
                    if (obj != null && !obj.optString("id", "").isEmpty()) {
                        r.placedStations.put(obj.optString("id"), new JSONObject(obj.toString()));
                    }
                }
                JSONArray pb = savedState.optJSONArray("playerBuildings");
                if (pb != null) for (int i = 0; i < pb.length(); i++) {
                    JSONObject obj = pb.optJSONObject(i);
                    if (obj != null && !obj.optString("id", "").isEmpty()) {
                        r.playerBuildings.put(obj.optString("id"), new JSONObject(obj.toString()));
                    }
                }
                JSONArray vd = savedState.optJSONArray("villagesDev");
                if (vd != null) for (int i = 0; i < vd.length(); i++) {
                    JSONObject obj = vd.optJSONObject(i);
                    if (obj != null && !obj.optString("villageId", "").isEmpty()) {
                        r.villagesDev.put(obj.optString("villageId"), new JSONObject(obj.toString()));
                    }
                }
                JSONArray lm = savedState.optJSONArray("discoveredLandmarks");
                if (lm != null) for (int i = 0; i < lm.length(); i++) {
                    String id = lm.optString(i, "");
                    if (!id.isEmpty()) r.discoveredLandmarks.add(id);
                }
                JSONArray di = savedState.optJSONArray("droppedItems");
                if (di != null) for (int i = 0; i < di.length(); i++) {
                    JSONObject obj = di.optJSONObject(i);
                    if (obj != null && !obj.optString("id", "").isEmpty()) {
                        r.droppedItems.put(obj.optString("id"), new JSONObject(obj.toString()));
                    }
                }
                JSONArray ta = savedState.optJSONArray("tamedAnimals");
                if (ta != null) for (int i = 0; i < ta.length(); i++) {
                    JSONObject obj = ta.optJSONObject(i);
                    if (obj != null && !obj.optString("id", "").isEmpty()) {
                        JSONObject copy = new JSONObject(obj.toString());
                        copy.put("capacity", getLanAnimalSeatCapacity(copy.optString("species", "")));
                        copy.put("driverPlayerId", JSONObject.NULL);
                        copy.put("riderPlayerId", JSONObject.NULL);
                        copy.put("passengerPlayerIds", new JSONArray());
                        copy.put("seatAssignments", new JSONArray());
                        copy.put("leaderPlayerId", JSONObject.NULL);
                        copy.put("cartId", JSONObject.NULL);
                        String cleanedName = copy.isNull("customName") ? null : sanitizeAndValidateAnimalName(copy.optString("customName", ""));
                        if (cleanedName != null) {
                            copy.put("customName", cleanedName);
                        } else {
                            copy.remove("customName");
                        }
                        r.tamedAnimals.put(copy.optString("id"), copy);
                    }
                }
                JSONArray ca = savedState.optJSONArray("carts");
                if (ca != null) for (int i = 0; i < ca.length(); i++) {
                    JSONObject obj = ca.optJSONObject(i);
                    if (obj != null && !obj.optString("id", "").isEmpty()) {
                        JSONObject copy = new JSONObject(obj.toString());
                        String cid = copy.optString("id");
                        copy.put("driverPlayerId", JSONObject.NULL);
                        copy.put("capacity", getLanCartSeatCapacity());
                        copy.put("passengerPlayerIds", new JSONArray());
                        copy.put("seatAssignments", new JSONArray());
                        JSONArray hIds = copy.optJSONArray("hitchedAnimalIds");
                        if (hIds != null) {
                            for (int hi = 0; hi < hIds.length(); hi++) {
                                String aid = hIds.optString(hi, "");
                                JSONObject animal = aid.isEmpty() ? null : r.tamedAnimals.get(aid);
                                if (animal != null) {
                                    animal.put("cartId", cid);
                                    animal.put("hasHarness", true);
                                }
                            }
                        }
                        r.carts.put(cid, copy);
                    }
                }
                JSONArray tpa = savedState.optJSONArray("tetherPosts");
                if (tpa != null) for (int i = 0; i < tpa.length(); i++) {
                    JSONObject obj = tpa.optJSONObject(i);
                    if (obj != null && !obj.optString("postId", "").isEmpty()) {
                        r.tetherPosts.put(obj.optString("postId"), new JSONObject(obj.toString()));
                    }
                }
                JSONArray ala = savedState.optJSONArray("activeLeashes");
                if (ala != null) for (int i = 0; i < ala.length(); i++) {
                    JSONObject obj = ala.optJSONObject(i);
                    if (obj != null && !obj.optString("animalId", "").isEmpty()
                            && !"PLAYER".equals(obj.optString("sourceType", ""))
                            && !obj.optString("sourceEntityId", "").isEmpty()) {
                        r.activeLeashes.put(obj.optString("animalId"), new JSONObject(obj.toString()));
                    }
                }
                JSONArray de = savedState.optJSONArray("deadEntities");
                if (de != null) for (int i = 0; i < de.length(); i++) {
                    JSONObject obj = de.optJSONObject(i);
                    if (obj != null && !obj.optString("id", "").isEmpty()) {
                        EntityRecord er = new EntityRecord();
                        er.id = obj.optString("id");
                        er.kind = "animal".equals(obj.optString("kind")) ? "animal" : "enemy";
                        er.archetype = "default";
                        er.maxHp = 100;
                        er.hp = 0;
                        er.isDead = true;
                        er.diedAtMs = r.createdAt;
                        er.state = "dead";
                        er.lastUpdatedAtMs = r.createdAt;
                        r.entities.put(er.id, er);
                    }
                }
            }

            PlayerRecord host = new PlayerRecord();
            host.playerId = r.hostId;
            host.networkEntityId = "net_" + r.hostId;
            host.displayName = r.hostName;
            host.isHost = true;
            host.isReady = true;
            host.joinedAt = r.createdAt;
            host.partyJoinedAt = r.createdAt;
            host.avatarColor = AVATAR_COLORS[0];
            host.characterId = sanitizeCharacterId(options.optString("characterId", DEFAULT_CHARACTER_ID), DEFAULT_CHARACTER_ID);
            host.coins = "creative".equals(r.worldType) ? 500 : 0;
            host.posX = 0;
            host.posY = 0;
            host.posZ = 4;
            host.posYaw = 0;
            host.state = defaultPlayerState(0, host.networkEntityId, r.createdAt);
            host.state.put("characterId", host.characterId);
            r.players.put(host.playerId, host);

            String token = randomId("tok", 16);
            sessions.clear();
            sessions.put(host.playerId, new PlayerSession(host.playerId, token));
            chatHistory.clear();
            room = r;

            JSONObject res = new JSONObject();
            res.put("ok", true);
            res.put("room", buildRoomSnapshot());
            res.put("playerId", host.playerId);
            res.put("sessionToken", token);
            res.put("wsPath", "/api/multiplayer/ws?roomId=" + r.roomId + "&playerId=" + host.playerId + "&token=" + token + "&gameVersion=" + r.gameVersion);
            return res;
        }
    }

    private JSONObject joinPlayer(JSONObject options) throws Exception {
        synchronized (roomLock) {
            JSONObject res = new JSONObject();
            if (room == null) {
                res.put("_status", 404);
                res.put("ok", false);
                res.put("error", "ROOM_NOT_FOUND");
                res.put("message", "LAN game not found.");
                return res;
            }
            String codeOrId = options.optString("roomCodeOrId", "").trim();
            if (!codeOrId.isEmpty() && !codeOrId.equalsIgnoreCase(room.roomCode) && !codeOrId.equals(room.roomId)) {
                res.put("_status", 404);
                res.put("ok", false);
                res.put("error", "ROOM_NOT_FOUND");
                res.put("message", "Invalid LAN code.");
                return res;
            }
            if (room.players.size() >= MAX_LAN_PLAYERS) {
                res.put("_status", 409);
                res.put("ok", false);
                res.put("error", "ROOM_FULL");
                res.put("message", "LAN GAME FULL (4 / 4 players).");
                return res;
            }
            String clientVersion = options.optString("gameVersion", "");
            if (!isExactGameVersionMatch(clientVersion, room.gameVersion)) {
                JSONObject mismatch = buildVersionMismatchJson(clientVersion, room.gameVersion);
                mismatch.put("_status", 409);
                return mismatch;
            }

            PlayerRecord p = new PlayerRecord();
            p.playerId = randomId("pl", 8);
            p.networkEntityId = "net_" + p.playerId;
            p.displayName = sanitizeText(options.optString("playerName", "Player " + (room.players.size() + 1)), 24, "Player");
            p.isHost = false;
            p.isReady = false;
            p.joinedAt = System.currentTimeMillis();
            p.partyJoinedAt = p.joinedAt;
            p.avatarColor = AVATAR_COLORS[room.players.size() % AVATAR_COLORS.length];
            p.characterId = sanitizeCharacterId(options.optString("characterId", DEFAULT_CHARACTER_ID), DEFAULT_CHARACTER_ID);
            p.coins = "creative".equals(room.worldType) ? 500 : 0;
            double xOff = (room.players.size() - 1) * 2.2;
            p.posX = xOff;
            p.posY = 0;
            p.posZ = 4;
            p.posYaw = 0;
            p.state = defaultPlayerState(xOff, p.networkEntityId, p.joinedAt);
            p.state.put("characterId", p.characterId);

            String token = randomId("tok", 16);
            room.players.put(p.playerId, p);
            sessions.put(p.playerId, new PlayerSession(p.playerId, token));

            JSONObject snap = buildRoomSnapshot();
            broadcast("ROOM_STATE", "server", snap, null);

            res.put("_status", 200);
            res.put("ok", true);
            res.put("room", snap);
            res.put("playerId", p.playerId);
            res.put("sessionToken", token);
            res.put("wsPath", "/api/multiplayer/ws?roomId=" + room.roomId + "&playerId=" + p.playerId + "&token=" + token + "&gameVersion=" + room.gameVersion);
            return res;
        }
    }

    private void removePlayer(String playerId, String reason) {
        synchronized (roomLock) {
            if (room == null || !room.players.containsKey(playerId)) return;
            boolean isHost = playerId.equals(room.hostId);
            releasePlayerTransportLocks(playerId);
            removePlayerFromParty(playerId);
            PlayerSession sess = sessions.remove(playerId);
            if (sess != null) sess.close(1000, reason);
            room.players.remove(playerId);

            if (isHost) {
                try {
                    JSONObject closed = new JSONObject();
                    closed.put("reason", "LAN host ended the session.");
                    broadcast("ROOM_CLOSED", "server", closed, null);
                } catch (Exception ignored) {
                }
                for (PlayerSession other : sessions.values()) {
                    other.close(4000, "LAN host ended the session.");
                }
                sessions.clear();
                room = null;
                return;
            }

            try {
                JSONObject snap = buildRoomSnapshot();
                JSONObject leavePayload = new JSONObject();
                leavePayload.put("playerId", playerId);
                leavePayload.put("reason", reason);
                leavePayload.put("room", snap);
                broadcast("PLAYER_LEAVE", playerId, leavePayload, null);
                broadcast("ROOM_STATE", "server", snap, null);
                broadcastAllPartyStates();
            } catch (Exception ignored) {
            }
        }
    }

    private static int resolveEntityMaxHp(String kind, String archetype) {
        if ("enemy".equals(kind)) {
            Integer val = LAN_ENEMY_MAX_HP.get(archetype);
            return val != null ? val : 80;
        }
        if ("animal".equals(kind)) {
            Integer val = LAN_ANIMAL_MAX_HP.get(archetype);
            return val != null ? val : 50;
        }
        Integer val = LAN_NPC_MAX_HP.get(archetype);
        return val != null ? val : 100;
    }

    private static boolean isBossArchetypeOrFlag(String kind, String archetype, boolean isBossFlag) {
        return isBossFlag || ("enemy".equals(kind) && "ancient_guardian".equals(archetype));
    }

    private static double deterministicLootRoll(String seedKey) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] d = md.digest(seedKey.getBytes(StandardCharsets.UTF_8));
            long v = ((d[0] & 0xFFL) << 24) | ((d[1] & 0xFFL) << 16) | ((d[2] & 0xFFL) << 8) | (d[3] & 0xFFL);
            return v / 4294967296.0;
        } catch (Exception e) {
            return 0.5;
        }
    }

    private JSONObject buildPlayerVitalsPayload(PlayerRecord p) throws Exception {
        JSONObject v = new JSONObject();
        v.put("playerId", p.playerId);
        v.put("networkEntityId", p.networkEntityId);
        v.put("health", p.health);
        v.put("maxHealth", p.maxHealth);
        v.put("isDead", p.isDead);
        v.put("reviveAtMs", p.reviveAtMs != null ? p.reviveAtMs : JSONObject.NULL);
        return v;
    }

    private JSONObject buildProgressionPayload(PlayerRecord p, String reason) throws Exception {
        JSONObject prog = new JSONObject();
        prog.put("playerId", p.playerId);
        prog.put("coins", p.coins);
        prog.put("xp", p.xp);
        prog.put("level", p.level);
        prog.put("xpToNextLevel", p.level * 100);
        prog.put("reason", reason);
        return prog;
    }

    private void grantProgression(String playerId, int deltaXp, int deltaCoins, String reason) {
        if (room == null) return;
        PlayerRecord p = room.players.get(playerId);
        if (p == null) return;
        if (deltaCoins != 0) {
            p.coins = Math.max(0, Math.min(MAX_PLAYER_COINS, p.coins + deltaCoins));
        }
        if (deltaXp > 0 && p.level < MAX_PLAYER_LEVEL) {
            p.xp += deltaXp;
            while (p.level < MAX_PLAYER_LEVEL && p.xp >= p.level * 100) {
                p.xp -= p.level * 100;
                p.level += 1;
            }
            if (p.level >= MAX_PLAYER_LEVEL) {
                p.level = MAX_PLAYER_LEVEL;
                p.xp = 0;
            }
        }
        try {
            sendTo(playerId, "PROGRESSION_UPDATED", buildProgressionPayload(p, reason));
        } catch (Exception ignored) {
        }
    }

    private void grantIdempotentReward(
            String playerId,
            String grantId,
            String mode,
            String sourceKind,
            String sourceId,
            String archetype,
            int xp,
            int coins,
            List<LootDropSpec> items,
            String reason,
            long now
    ) {
        if (room == null) return;
        PlayerRecord p = room.players.get(playerId);
        if (p == null) return;
        if (p.claimedRewardIds.contains(grantId)) return;
        p.claimedRewardIds.add(grantId);
        if (p.claimedRewardIds.size() > 256) {
            p.claimedRewardIds.subList(0, p.claimedRewardIds.size() - 256).clear();
        }

        int xpAmt = Math.max(0, xp);
        int coinsAmt = Math.max(0, coins);
        grantProgression(playerId, xpAmt, coinsAmt, reason);

        try {
            JSONArray grantedItems = new JSONArray();
            if (items != null) {
                for (LootDropSpec item : items) {
                    if (item == null || item.itemId == null || item.itemId.isEmpty() || item.count <= 0) continue;
                    JSONObject io = new JSONObject();
                    io.put("itemId", item.itemId);
                    io.put("count", item.count);
                    grantedItems.put(io);
                }
            }
            JSONObject loot = new JSONObject();
            loot.put("grantId", grantId);
            loot.put("playerId", playerId);
            loot.put("mode", mode);
            loot.put("sourceKind", sourceKind);
            loot.put("sourceId", sourceId);
            if (archetype != null && !archetype.isEmpty()) loot.put("archetype", archetype);
            loot.put("xp", xpAmt);
            loot.put("coins", coinsAmt);
            loot.put("items", grantedItems);
            loot.put("reason", reason);
            loot.put("timestamp", now);
            sendTo(playerId, "LOOT_GRANTED", loot);
        } catch (Exception ignored) {
        }
    }

    private JSONObject syncBossEncounterFromEntity(
            EntityRecord entity,
            String fallbackTargetId,
            boolean broadcastIfChanged,
            long now
    ) {
        if (room == null || !isBossArchetypeOrFlag(entity.kind, entity.archetype, entity.isBoss)) {
            return null;
        }
        entity.isBoss = true;
        int phase = entity.hp <= (entity.maxHp / 2) ? 2 : 1;
        entity.bossPhase = phase;
        JSONObject prev = room.bossEncounters.get(entity.id);
        String nextAttackState = entity.attackState != null
                ? entity.attackState
                : (prev != null ? prev.optString("attackState", "idle") : "idle");
        String nextTargetId = entity.targetPlayerId != null
                ? entity.targetPlayerId
                : (prev != null && !prev.isNull("targetPlayerId") ? prev.optString("targetPlayerId", null) : fallbackTargetId);

        try {
            JSONObject dmgObj = new JSONObject();
            for (Map.Entry<String, Integer> de : entity.damageByPlayer.entrySet()) {
                dmgObj.put(de.getKey(), de.getValue());
            }
            JSONObject next = new JSONObject();
            next.put("bossId", entity.id);
            next.put("archetype", entity.archetype);
            next.put("hp", entity.hp);
            next.put("maxHp", entity.maxHp);
            next.put("isDead", entity.isDead);
            next.put("state", entity.state);
            next.put("attackState", nextAttackState);
            next.put("phase", phase);
            next.put("targetPlayerId", entity.isDead || nextTargetId == null ? JSONObject.NULL : nextTargetId);
            next.put("damageByPlayer", dmgObj);
            next.put("x", entity.x);
            next.put("y", entity.y);
            next.put("z", entity.z);
            next.put("yaw", entity.yaw);
            next.put("killSeq", entity.killSeq);
            next.put("updatedAtMs", now);

            String prevTarget = (prev == null || prev.isNull("targetPlayerId")) ? null : prev.optString("targetPlayerId", null);
            String curTarget = entity.isDead ? null : nextTargetId;
            boolean changed = prev == null
                    || prev.optInt("hp", -1) != entity.hp
                    || prev.optInt("maxHp", -1) != entity.maxHp
                    || prev.optBoolean("isDead", false) != entity.isDead
                    || prev.optInt("phase", 1) != phase
                    || !nextAttackState.equals(prev.optString("attackState", ""))
                    || !String.valueOf(curTarget).equals(String.valueOf(prevTarget))
                    || !entity.state.equals(prev.optString("state", ""));

            room.bossEncounters.put(entity.id, next);
            if (broadcastIfChanged && changed) {
                broadcast("BOSS_STATE_UPDATED", room.hostId != null ? room.hostId : "server", new JSONObject(next.toString()), null);
            }
            return next;
        } catch (Exception e) {
            return null;
        }
    }

    private void resolveEnemyOrBossLoot(EntityRecord entity, String killerId, long now) {
        if (room == null) return;
        entity.killSeq += 1;
        int killSeq = entity.killSeq;
        EnemyLootTableSpec table = LAN_ENEMY_LOOT_TABLES.get(entity.archetype);
        if (table == null) table = LAN_ENEMY_LOOT_TABLES.get("bandit_scout");
        boolean isBoss = isBossArchetypeOrFlag(entity.kind, entity.archetype, entity.isBoss || table.isBoss);

        List<LootDropSpec> killerPersonalItems = new ArrayList<>();
        for (LootDropSpec drop : table.personalItems) {
            double roll = deterministicLootRoll(entity.id + ":k" + killSeq + ":" + drop.itemId + ":personal");
            if (roll <= drop.chance) {
                killerPersonalItems.add(drop);
            }
        }

        grantIdempotentReward(
                killerId,
                "loot:" + entity.id + ":k" + killSeq + ":" + killerId + ":personal",
                "personal",
                isBoss ? "boss" : "enemy",
                entity.id,
                entity.archetype,
                table.personalXp,
                table.personalCoins,
                killerPersonalItems,
                isBoss ? ("boss_killed:" + entity.archetype) : "enemy_killed",
                now
        );

        List<String> contributors = new ArrayList<>();
        for (Map.Entry<String, Integer> entry : entity.damageByPlayer.entrySet()) {
            if (entry.getValue() > 0 && room.players.containsKey(entry.getKey())) {
                contributors.add(entry.getKey());
            }
        }
        if (!contributors.contains(killerId)) {
            contributors.add(killerId);
        }

        if (isBoss) {
            for (String pid : contributors) {
                if (pid.equals(killerId)) continue;
                grantIdempotentReward(
                        pid,
                        "loot:" + entity.id + ":k" + killSeq + ":" + pid + ":personal",
                        "personal",
                        "boss",
                        entity.id,
                        entity.archetype,
                        Math.max(10, (int) Math.round(table.personalXp * 0.5)),
                        Math.max(5, (int) Math.round(table.personalCoins * 0.5)),
                        killerPersonalItems,
                        "boss_assist:" + entity.archetype,
                        now
                );
            }
        }

        if (table.hasShared && !contributors.isEmpty()) {
            PlayerRecord killer = room.players.get(killerId);
            PartyRecord party = (killer != null && killer.partyId != null) ? room.parties.get(killer.partyId) : null;
            Set<String> sharedRecipients = new LinkedHashSet<>(contributors);
            if (party != null) {
                for (String mid : party.memberIds) {
                    if (room.players.containsKey(mid)) sharedRecipients.add(mid);
                }
            }
            int divisor = Math.max(1, sharedRecipients.size());
            int sharedXpEach = Math.max(5, (int) Math.round((double) table.sharedXpPool / divisor));
            int sharedCoinsEach = Math.max(3, (int) Math.round((double) table.sharedCoinsPool / divisor));
            for (String pid : sharedRecipients) {
                grantIdempotentReward(
                        pid,
                        "loot:" + entity.id + ":k" + killSeq + ":" + pid + ":shared",
                        "shared",
                        isBoss ? "boss" : "enemy",
                        entity.id,
                        entity.archetype,
                        sharedXpEach,
                        sharedCoinsEach,
                        table.sharedItems,
                        "shared_loot:" + entity.archetype,
                        now
                );
            }
        }

        if (!table.worldDrops.isEmpty()) {
            for (int i = 0; i < table.worldDrops.size(); i++) {
                LootDropSpec wd = table.worldDrops.get(i);
                double roll = deterministicLootRoll(entity.id + ":k" + killSeq + ":" + wd.itemId + ":world:" + i);
                if (roll > wd.chance) continue;
                String dropId = "drop_loot_" + entity.id + "_k" + killSeq + "_" + i;
                if (dropId.length() > 64) dropId = dropId.substring(0, 64);
                if (room.droppedItems.containsKey(dropId)) continue;
                double offsetX = (i - (table.worldDrops.size() - 1) * 0.5) * 0.65;
                double dx = Math.round((entity.x + offsetX) * 100.0) / 100.0;
                double dy = Math.round(entity.y * 100.0) / 100.0;
                double dz = Math.round((entity.z + 0.35) * 100.0) / 100.0;
                String label = wd.label != null ? wd.label : wd.itemId;
                try {
                    JSONObject dropRec = new JSONObject();
                    dropRec.put("id", dropId);
                    dropRec.put("itemId", wd.itemId);
                    dropRec.put("count", wd.count);
                    dropRec.put("label", label);
                    dropRec.put("x", dx);
                    dropRec.put("y", dy);
                    dropRec.put("z", dz);
                    dropRec.put("droppedBy", entity.id);
                    room.droppedItems.put(dropId, dropRec);
                    if (room.droppedItems.size() > 200) {
                        String oldest = room.droppedItems.keySet().iterator().next();
                        room.droppedItems.remove(oldest);
                    }

                    JSONObject evData = new JSONObject();
                    evData.put("dropId", dropId);
                    evData.put("itemId", wd.itemId);
                    evData.put("count", wd.count);
                    evData.put("label", label);
                    evData.put("x", dx);
                    evData.put("y", dy);
                    evData.put("z", dz);
                    evData.put("droppedBy", entity.id);
                    evData.put("mode", "world_drop");

                    JSONObject env = new JSONObject();
                    env.put("event", "ITEM_DROPPED");
                    env.put("data", evData);
                    env.put("actorId", killerId);
                    env.put("serverTimestamp", now);
                    broadcast("GAME_EVENT", killerId, env, null);
                } catch (Exception ignored) {
                }
            }
        }
    }

    private boolean applyAuthoritativeDamage(
            String attackerId,
            String targetKind,
            String targetId,
            String archetype,
            int damage,
            boolean isCritOrHeadshot,
            double hitX,
            double hitY,
            double hitZ,
            long now
    ) {
        if (room == null) return false;
        PlayerRecord attacker = room.players.get(attackerId);
        if (attacker == null) return false;

        try {
            if ("player".equals(targetKind)) {
                if (targetId.equals(attackerId)) return false;
                PlayerRecord targetPlayer = room.players.get(targetId);
                if (targetPlayer == null || targetPlayer.isDead) return false;
                boolean sameParty = attacker.partyId != null && attacker.partyId.equals(targetPlayer.partyId);
                if (sameParty) {
                    if (!room.friendlyFire) {
                        JSONObject err = new JSONObject();
                        err.put("code", "FRIENDLY_FIRE_DISABLED");
                        err.put("message", "Friendly fire is disabled for party members.");
                        sendTo(attackerId, "ERROR", err);
                        return false;
                    }
                } else {
                    return false;
                }
                if (Math.hypot(hitX - targetPlayer.posX, hitZ - targetPlayer.posZ) > 6.5 || Math.abs(hitY - targetPlayer.posY) > 5.5) {
                    JSONObject err = new JSONObject();
                    err.put("code", "TARGET_POSITION_MISMATCH");
                    err.put("message", "Hit rejected: target player is not at that location.");
                    sendTo(attackerId, "ERROR", err);
                    return false;
                }
                targetPlayer.health = Math.max(0, targetPlayer.health - damage);
                targetPlayer.lastDamageAtMs = now;
                if (targetPlayer.health <= 0) {
                    targetPlayer.isDead = true;
                    targetPlayer.reviveAtMs = now + 2000L;
                }
                if (targetPlayer.state != null) {
                    targetPlayer.state.put("health", targetPlayer.health);
                    targetPlayer.state.put("isDead", targetPlayer.isDead);
                }
                broadcast("PLAYER_VITALS", targetId, buildPlayerVitalsPayload(targetPlayer), null);
                if (targetPlayer.isDead) {
                    releasePlayerTransportLocks(targetId);
                    JSONObject pd = new JSONObject();
                    pd.put("playerId", targetId);
                    pd.put("killerId", attackerId);
                    pd.put("displayName", targetPlayer.displayName);
                    pd.put("x", hitX);
                    pd.put("y", hitY);
                    pd.put("z", hitZ);
                    JSONObject env = new JSONObject();
                    env.put("event", "PLAYER_DIED");
                    env.put("data", pd);
                    env.put("actorId", attackerId);
                    env.put("serverTimestamp", now);
                    broadcast("GAME_EVENT", attackerId, env, null);
                }
                return true;
            }

            if (!"npc".equals(targetKind) && !"animal".equals(targetKind) && !"enemy".equals(targetKind)) {
                return false;
            }

            EntityRecord entity = room.entities.get(targetId);
            if (entity == null) {
                String resolvedArch = sanitizeText(archetype, 48, "default");
                int maxHp = resolveEntityMaxHp(targetKind, resolvedArch);
                entity = new EntityRecord();
                entity.id = targetId;
                entity.kind = targetKind;
                entity.archetype = resolvedArch;
                entity.maxHp = maxHp;
                entity.hp = maxHp;
                entity.isDead = false;
                entity.diedAtMs = 0;
                entity.x = hitX;
                entity.y = hitY;
                entity.z = hitZ;
                entity.yaw = 0;
                entity.state = "idle";
                entity.lastUpdatedAtMs = now;
                entity.killSeq = 0;
                entity.targetPlayerId = attackerId;
                entity.isBoss = isBossArchetypeOrFlag(targetKind, resolvedArch, false);
                entity.bossPhase = 1;
                entity.attackState = "idle";
                room.entities.put(targetId, entity);
            }

            if (!targetKind.equals(entity.kind)) return false;
            boolean syncStale = now - entity.lastUpdatedAtMs > 1500L;
            double horizDelta = Math.hypot(hitX - entity.x, hitZ - entity.z);
            double vertDelta = Math.abs(hitY - entity.y);
            if (syncStale && horizDelta <= 24.0 && vertDelta <= 10.0) {
                entity.x = hitX;
                entity.y = hitY;
                entity.z = hitZ;
                entity.lastUpdatedAtMs = now;
            } else if (horizDelta > 6.5 || vertDelta > 5.5) {
                return false;
            }
            if (entity.isDead) return false;

            int actualDamage = Math.min(entity.hp, Math.max(1, damage));
            entity.hp = Math.max(0, entity.hp - damage);
            entity.damageByPlayer.put(attackerId, entity.damageByPlayer.getOrDefault(attackerId, 0) + actualDamage);
            entity.targetPlayerId = attackerId;

            boolean killed = entity.hp <= 0;
            if (killed) {
                entity.isDead = true;
                entity.diedAtMs = now;
            }

            JSONObject bossEncounter = syncBossEncounterFromEntity(entity, attackerId, true, now);

            String damagedEvent = "npc".equals(targetKind) ? "NPC_DAMAGED" : ("animal".equals(targetKind) ? "ANIMAL_DAMAGED" : "ENEMY_DAMAGED");
            String diedEvent = "npc".equals(targetKind) ? "NPC_DIED" : ("animal".equals(targetKind) ? "ANIMAL_DIED" : "ENEMY_DIED");

            JSONObject dmgData = new JSONObject();
            dmgData.put("targetId", targetId);
            dmgData.put("archetype", entity.archetype);
            dmgData.put("attackerId", attackerId);
            dmgData.put("damage", damage);
            dmgData.put("hp", entity.hp);
            dmgData.put("maxHp", entity.maxHp);
            dmgData.put("isCrit", isCritOrHeadshot);
            dmgData.put("isBoss", bossEncounter != null);
            if (bossEncounter != null) dmgData.put("bossPhase", bossEncounter.optInt("phase", 1));
            dmgData.put("x", hitX);
            dmgData.put("y", hitY);
            dmgData.put("z", hitZ);
            JSONObject dmgOut = new JSONObject();
            dmgOut.put("event", damagedEvent);
            dmgOut.put("data", dmgData);
            dmgOut.put("actorId", attackerId);
            dmgOut.put("serverTimestamp", now);
            broadcast("GAME_EVENT", attackerId, dmgOut, null);

            if (killed) {
                if ("enemy".equals(targetKind)) {
                    resolveEnemyOrBossLoot(entity, attackerId, now);
                } else if ("animal".equals(targetKind)) {
                    grantProgression(attackerId, 12, 0, "animal_hunted");
                }
                JSONObject diedData = new JSONObject();
                diedData.put("targetId", targetId);
                diedData.put("archetype", entity.archetype);
                diedData.put("killerId", attackerId);
                if ("enemy".equals(targetKind)) diedData.put("isBoss", bossEncounter != null);
                diedData.put("x", entity.x);
                diedData.put("y", entity.y);
                diedData.put("z", entity.z);
                JSONObject diedOut = new JSONObject();
                diedOut.put("event", diedEvent);
                diedOut.put("data", diedData);
                diedOut.put("actorId", attackerId);
                diedOut.put("serverTimestamp", now);
                broadcast("GAME_EVENT", attackerId, diedOut, null);
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private void handleWsMessage(String playerId, String rawText) {
        try {
            JSONObject msg = new JSONObject(rawText);
            String type = msg.optString("type", "");
            JSONObject payload = msg.optJSONObject("payload");
            if (payload == null) payload = new JSONObject();

            synchronized (roomLock) {
                if (room == null || !room.players.containsKey(playerId)) return;
                PlayerRecord player = room.players.get(playerId);
                if (player == null) return;

                switch (type) {
                    case "CONNECT": {
                        String clientVersion = payload.optString("gameVersion", "");
                        if (!isExactGameVersionMatch(clientVersion, room.gameVersion)) {
                            JSONObject mismatch = buildVersionMismatchJson(clientVersion, room.gameVersion);
                            JSONObject errPayload = new JSONObject();
                            errPayload.put("code", "VERSION_MISMATCH");
                            errPayload.put("hostVersion", mismatch.opt("hostVersion"));
                            errPayload.put("clientVersion", mismatch.opt("clientVersion"));
                            errPayload.put("message", mismatch.optString("message", "Game version mismatch."));
                            sendTo(playerId, "ERROR", errPayload);
                            PlayerSession badSess = sessions.get(playerId);
                            if (badSess != null) {
                                badSess.close(WS_CLOSE_VERSION_MISMATCH, "VERSION_MISMATCH");
                            }
                            removePlayer(playerId, "version_mismatch");
                            return;
                        }
                        String name = sanitizeText(payload.optString("displayName", ""), 24, "");
                        if (!name.isEmpty()) player.displayName = name;
                        if (payload.has("characterId")) {
                            String reqChar = payload.optString("characterId", "");
                            if (ALLOWED_CHARACTER_IDS.contains(reqChar)) {
                                player.characterId = reqChar;
                                if (player.state != null) player.state.put("characterId", reqChar);
                            }
                        }
                        long now = System.currentTimeMillis();
                        JSONObject snap = buildRoomSnapshot();
                        JSONObject connectRes = new JSONObject();
                        connectRes.put("playerId", playerId);
                        connectRes.put("room", snap);
                        sendTo(playerId, "CONNECT", connectRes);
                        broadcast("ROOM_STATE", "server", snap, null);
                        sendTo(playerId, "PLAYER_VITALS", buildPlayerVitalsPayload(player));
                        sendTo(playerId, "PROGRESSION_UPDATED", buildProgressionPayload(player, "reconnect"));
                        sendTo(playerId, "WORLD_SNAPSHOT", buildWorldSnapshotForPlayer(playerId, now));
                        JSONObject chatHist = new JSONObject();
                        chatHist.put("messages", new JSONArray(chatHistory));
                        sendTo(playerId, "CHAT_HISTORY", chatHist);
                        sendTo(playerId, "PARTY_STATE", buildPartySnapshotForPlayer(playerId));
                        if ("in-game".equals(room.status)) {
                            sendTo(playerId, "START_GAME", buildGameStartPayload(snap));
                        }
                        break;
                    }
                    case "PING": {
                        JSONObject pong = new JSONObject();
                        pong.put("clientSentAt", payload.optLong("clientSentAt", System.currentTimeMillis()));
                        pong.put("serverTimestamp", System.currentTimeMillis());
                        sendTo(playerId, "PONG", pong);
                        break;
                    }
                    case "READY": {
                        player.isReady = payload.optBoolean("ready", false);
                        broadcast("ROOM_STATE", "server", buildRoomSnapshot(), null);
                        break;
                    }
                    case "START_GAME": {
                        if (!playerId.equals(room.hostId)) return;
                        long now = System.currentTimeMillis();
                        room.status = "in-game";
                        materializeWorldTime(now);
                        JSONObject snap = buildRoomSnapshot();
                        broadcast("ROOM_STATE", "server", snap, null);
                        for (Map.Entry<String, PlayerRecord> entry : room.players.entrySet()) {
                            String pid = entry.getKey();
                            PlayerRecord pl = entry.getValue();
                            sendTo(pid, "PLAYER_VITALS", buildPlayerVitalsPayload(pl));
                            sendTo(pid, "PROGRESSION_UPDATED", buildProgressionPayload(pl, "start_game"));
                            sendTo(pid, "WORLD_SNAPSHOT", buildWorldSnapshotForPlayer(pid, now));
                        }
                        broadcast("START_GAME", playerId, buildGameStartPayload(snap), null);
                        break;
                    }
                    case "PLAYER_STATE": {
                        double x = payload.optDouble("x", Double.NaN);
                        double y = payload.optDouble("y", Double.NaN);
                        double z = payload.optDouble("z", Double.NaN);
                        if (Double.isNaN(x) || Double.isNaN(y) || Double.isNaN(z)) return;
                        long now = System.currentTimeMillis();
                        double rx = Math.round(x * 1000.0) / 1000.0;
                        double ry = Math.round(y * 1000.0) / 1000.0;
                        double rz = Math.round(z * 1000.0) / 1000.0;
                        double ryaw = Math.round(payload.optDouble("yaw", 0.0) * 1000.0) / 1000.0;
                        player.posX = rx;
                        player.posY = ry;
                        player.posZ = rz;
                        player.posYaw = ryaw;
                        JSONObject flat = new JSONObject();
                        flat.put("x", rx);
                        flat.put("y", ry);
                        flat.put("z", rz);
                        flat.put("yaw", ryaw);
                        if (payload.has("aimYaw") && !Double.isNaN(payload.optDouble("aimYaw", Double.NaN))) {
                            flat.put("aimYaw", Math.round(payload.optDouble("aimYaw", 0.0) * 1000.0) / 1000.0);
                        }
                        if (payload.has("pitch") && !Double.isNaN(payload.optDouble("pitch", Double.NaN))) {
                            flat.put("pitch", Math.round(payload.optDouble("pitch", 0.0) * 1000.0) / 1000.0);
                        }
                        flat.put("vx", Math.round(payload.optDouble("vx", 0.0) * 100.0) / 100.0);
                        flat.put("vy", Math.round(payload.optDouble("vy", 0.0) * 100.0) / 100.0);
                        flat.put("vz", Math.round(payload.optDouble("vz", 0.0) * 100.0) / 100.0);
                        String ms = payload.optString("movementState", "idle");
                        if (!"idle".equals(ms) && !"walking".equals(ms) && !"running".equals(ms) && !"jumping".equals(ms) && !"falling".equals(ms)) {
                            ms = "idle";
                        }
                        flat.put("movementState", ms);
                        if (payload.has("animState") && !payload.optString("animState", "").isEmpty()) {
                            flat.put("animState", payload.optString("animState"));
                        }
                        flat.put("sprinting", payload.optBoolean("sprinting", false));
                        flat.put("jumping", payload.optBoolean("jumping", false));
                        flat.put("crouching", payload.optBoolean("crouching", false));
                        flat.put("grounded", payload.optBoolean("grounded", true));
                        if (payload.has("weaponId")) {
                            if (payload.isNull("weaponId")) {
                                flat.put("weaponId", JSONObject.NULL);
                            } else {
                                flat.put("weaponId", payload.optString("weaponId"));
                            }
                        }
                        if (payload.has("bowCharging")) flat.put("bowCharging", payload.optBoolean("bowCharging", false));
                        if (payload.has("bowCharge")) flat.put("bowCharge", Math.max(0.0, Math.min(1.0, payload.optDouble("bowCharge", 0.0))));
                        if (payload.has("shooting")) flat.put("shooting", payload.optBoolean("shooting", false));
                        if (payload.has("reloading")) flat.put("reloading", payload.optBoolean("reloading", false));
                        if (payload.has("characterId")) {
                            String nextChar = sanitizeCharacterId(payload.optString("characterId", ""), player.characterId);
                            player.characterId = nextChar;
                        }
                        flat.put("characterId", sanitizeCharacterId(player.characterId, DEFAULT_CHARACTER_ID));
                        if (payload.has("seq")) flat.put("seq", payload.optInt("seq", 0));
                        TransportSeatRef authSeat = resolveLanPlayerTransportSeat(playerId);
                        if (authSeat != null) {
                            flat.put("mountPose", "animal".equals(authSeat.kind) ? "riding" : "cart");
                            flat.put("mountedAnimalId", "animal".equals(authSeat.kind) ? authSeat.targetId : JSONObject.NULL);
                            flat.put("drivenCartId", "cart".equals(authSeat.kind) ? authSeat.targetId : JSONObject.NULL);
                            flat.put("mountSeatIndex", authSeat.seatIndex);
                            flat.put("mountRole", authSeat.role);
                        } else {
                            flat.put("mountPose", JSONObject.NULL);
                            flat.put("mountedAnimalId", JSONObject.NULL);
                            flat.put("drivenCartId", JSONObject.NULL);
                            flat.put("mountSeatIndex", JSONObject.NULL);
                            flat.put("mountRole", JSONObject.NULL);
                        }
                        flat.put("networkEntityId", player.networkEntityId);
                        flat.put("health", player.health);
                        flat.put("maxHealth", player.maxHealth);
                        flat.put("isDead", player.isDead);
                        flat.put("serverTime", now);
                        player.state = flat;
                        broadcast("PLAYER_STATE", playerId, flat, playerId);
                        break;
                    }
                    case "ENTITY_SYNC": {
                        if (!playerId.equals(room.hostId)) return;
                        if (!"in-game".equals(room.status)) return;
                        JSONArray entitiesArr = payload.optJSONArray("entities");
                        if (entitiesArr == null) return;
                        long now = System.currentTimeMillis();
                        JSONArray relayedEntities = new JSONArray();

                        for (int i = 0; i < entitiesArr.length(); i++) {
                            JSONObject delta = entitiesArr.optJSONObject(i);
                            if (delta == null) continue;
                            String entId = delta.optString("id", "");
                            String kind = delta.optString("kind", "");
                            if (entId.isEmpty() || (!"enemy".equals(kind) && !"animal".equals(kind) && !"npc".equals(kind))) continue;
                            JSONObject tamedMount = room.tamedAnimals.get(entId);
                            if (tamedMount != null) {
                                ensureLanAnimalSeats(tamedMount);
                                String mountDriver = optNullableString(tamedMount, "driverPlayerId");
                                if (mountDriver != null && !playerId.equals(mountDriver)) {
                                    continue;
                                }
                                tamedMount.put("x", delta.optDouble("x", tamedMount.optDouble("x", 0.0)));
                                tamedMount.put("y", delta.optDouble("y", tamedMount.optDouble("y", 0.0)));
                                tamedMount.put("z", delta.optDouble("z", tamedMount.optDouble("z", 0.0)));
                                tamedMount.put("yaw", delta.optDouble("yaw", tamedMount.optDouble("yaw", 0.0)));
                                if (delta.has("hp")) {
                                    tamedMount.put("hp", Math.max(0, (int) Math.round(delta.optDouble("hp", tamedMount.optDouble("hp", 60.0)))));
                                }
                                if (delta.has("companionCommand") && !delta.isNull("companionCommand")) {
                                    tamedMount.put("companionCommand", delta.optString("companionCommand", "follow"));
                                }
                                if (delta.has("priorCompanionCommand") && !delta.isNull("priorCompanionCommand")) {
                                    tamedMount.put("priorCompanionCommand", delta.optString("priorCompanionCommand", "follow"));
                                }
                                if (delta.has("guardAnchor")) {
                                    tamedMount.put("guardAnchor", delta.isNull("guardAnchor") ? JSONObject.NULL : delta.opt("guardAnchor"));
                                }
                                if (delta.has("guardTargetAnimalId")) {
                                    tamedMount.put("guardTargetAnimalId", delta.isNull("guardTargetAnimalId") ? JSONObject.NULL : delta.opt("guardTargetAnimalId"));
                                }
                            }
                            String archetype = sanitizeText(delta.optString("archetype", "default"), 48, "default");
                            int capMaxHp = resolveEntityMaxHp(kind, archetype);
                            boolean isBoss = isBossArchetypeOrFlag(kind, archetype, delta.optBoolean("isBoss", false));
                            double dx = delta.optDouble("x", 0.0);
                            double dy = delta.optDouble("y", 0.0);
                            double dz = delta.optDouble("z", 0.0);
                            if (Double.isNaN(dx)) dx = 0.0;
                            if (Double.isNaN(dy)) dy = 0.0;
                            if (Double.isNaN(dz)) dz = 0.0;
                            double dyaw = delta.optDouble("yaw", 0.0);
                            if (Double.isNaN(dyaw)) dyaw = 0.0;
                            String dstate = sanitizeText(delta.optString("state", "idle"), 32, "idle");

                            EntityRecord tracked = room.entities.get(entId);
                            if (tracked == null) {
                                int initMaxHp = delta.has("maxHp")
                                        ? Math.max(1, Math.min(capMaxHp, (int) Math.round(delta.optDouble("maxHp", capMaxHp))))
                                        : capMaxHp;
                                int initHp = delta.has("hp")
                                        ? Math.max(0, Math.min(initMaxHp, (int) Math.round(delta.optDouble("hp", initMaxHp))))
                                        : initMaxHp;
                                boolean deadInit = delta.optBoolean("isDead", false) || initHp <= 0;

                                tracked = new EntityRecord();
                                tracked.id = entId;
                                tracked.kind = kind;
                                tracked.archetype = archetype;
                                tracked.maxHp = initMaxHp;
                                tracked.hp = deadInit ? 0 : initHp;
                                tracked.isDead = deadInit;
                                tracked.diedAtMs = deadInit ? now : 0;
                                tracked.x = dx;
                                tracked.y = dy;
                                tracked.z = dz;
                                tracked.yaw = dyaw;
                                tracked.state = dstate;
                                tracked.lastUpdatedAtMs = now;
                                tracked.killSeq = 0;
                                if (delta.has("targetPlayerId") && !delta.isNull("targetPlayerId")) {
                                    tracked.targetPlayerId = delta.optString("targetPlayerId", null);
                                }
                                if (isBoss) {
                                    tracked.isBoss = true;
                                    tracked.bossPhase = delta.optInt("bossPhase", 1);
                                }
                                if (delta.has("attackState") && !delta.isNull("attackState")) tracked.attackState = delta.optString("attackState", null);
                                if (delta.has("dialogueState") && !delta.isNull("dialogueState")) tracked.dialogueState = delta.optString("dialogueState", null);
                                if (delta.has("dialoguePlayerId") && !delta.isNull("dialoguePlayerId")) tracked.dialoguePlayerId = delta.optString("dialoguePlayerId", null);
                                if (delta.has("questState") && !delta.isNull("questState")) tracked.questState = delta.optString("questState", null);
                                if (delta.has("schedulePeriod") && !delta.isNull("schedulePeriod")) tracked.schedulePeriod = delta.optString("schedulePeriod", null);
                                if (delta.has("worldId") && !delta.isNull("worldId")) tracked.worldId = delta.optString("worldId", null);
                                if (delta.has("chunkId") && !delta.isNull("chunkId")) tracked.chunkId = delta.optString("chunkId", null);
                                if (delta.has("loaded")) tracked.loaded = delta.optBoolean("loaded", true);
                                if (delta.optJSONObject("questTarget") != null) tracked.questTarget = delta.optJSONObject("questTarget");
                                room.entities.put(entId, tracked);
                            } else {
                                tracked.x = dx;
                                tracked.y = dy;
                                tracked.z = dz;
                                tracked.yaw = dyaw;
                                tracked.state = dstate;
                                tracked.lastUpdatedAtMs = now;
                                if (delta.has("worldId") && !delta.isNull("worldId")) tracked.worldId = delta.optString("worldId", null);
                                if (delta.has("chunkId") && !delta.isNull("chunkId")) tracked.chunkId = delta.optString("chunkId", null);
                                if (delta.has("loaded")) tracked.loaded = delta.optBoolean("loaded", true);
                                if (delta.optJSONObject("questTarget") != null) {
                                    JSONObject qt = new JSONObject(delta.optJSONObject("questTarget").toString());
                                    if (tracked.isDead) qt.put("lifecycle", "DEFEATED");
                                    tracked.questTarget = qt;
                                }
                                if (delta.has("targetPlayerId") && !delta.isNull("targetPlayerId")) {
                                    tracked.targetPlayerId = delta.optString("targetPlayerId", null);
                                } else if ("enemy".equals(kind) && "patrol".equals(dstate)) {
                                    tracked.targetPlayerId = null;
                                }
                                if (isBoss) {
                                    tracked.isBoss = true;
                                    if (delta.has("attackState") && !delta.isNull("attackState")) tracked.attackState = delta.optString("attackState", null);
                                }
                                if ("npc".equals(kind)) {
                                    if (delta.has("dialogueState") && !delta.isNull("dialogueState")) tracked.dialogueState = delta.optString("dialogueState", null);
                                    if (delta.has("dialoguePlayerId") && !delta.isNull("dialoguePlayerId")) tracked.dialoguePlayerId = delta.optString("dialoguePlayerId", null);
                                    if (delta.has("questState") && !delta.isNull("questState")) tracked.questState = delta.optString("questState", null);
                                    if (delta.has("schedulePeriod") && !delta.isNull("schedulePeriod")) tracked.schedulePeriod = delta.optString("schedulePeriod", null);
                                }
                                if (tracked.isDead
                                        && delta.has("isDead")
                                        && !delta.optBoolean("isDead", true)
                                        && (!delta.has("hp") || delta.optDouble("hp", 1.0) > 0)
                                        && now - tracked.diedAtMs >= 15000L) {
                                    tracked.isDead = false;
                                    tracked.hp = tracked.maxHp;
                                    tracked.diedAtMs = 0;
                                    tracked.damageByPlayer.clear();
                                }
                            }

                            if (tracked.isDead && tracked.questTarget != null) {
                                tracked.questTarget.put("lifecycle", "DEFEATED");
                            }
                            if (isBoss) {
                                syncBossEncounterFromEntity(tracked, tracked.targetPlayerId, true, now);
                            }

                            JSONObject relayed = new JSONObject(delta.toString());
                            relayed.put("hp", tracked.hp);
                            relayed.put("maxHp", tracked.maxHp);
                            relayed.put("isDead", tracked.isDead);
                            relayed.put("alive", !tracked.isDead);
                            relayed.put("loaded", tracked.loaded != null ? tracked.loaded : true);
                            if (tracked.worldId != null) relayed.put("worldId", tracked.worldId);
                            if (tracked.chunkId != null) relayed.put("chunkId", tracked.chunkId);
                            if (tracked.questTarget != null) relayed.put("questTarget", tracked.questTarget);
                            if (tracked.isBoss) {
                                relayed.put("isBoss", true);
                                relayed.put("bossPhase", tracked.bossPhase);
                            }
                            if (tracked.targetPlayerId != null) relayed.put("targetPlayerId", tracked.targetPlayerId);
                            if (tracked.attackState != null) relayed.put("attackState", tracked.attackState);
                            if (tracked.dialogueState != null) relayed.put("dialogueState", tracked.dialogueState);
                            if (tracked.dialoguePlayerId != null) relayed.put("dialoguePlayerId", tracked.dialoguePlayerId);
                            if (tracked.questState != null) relayed.put("questState", tracked.questState);
                            if (tracked.schedulePeriod != null) relayed.put("schedulePeriod", tracked.schedulePeriod);
                            relayedEntities.put(relayed);
                        }

                        JSONObject worldTime = materializeWorldTime(now);
                        JSONObject syncOut = new JSONObject();
                        syncOut.put("entities", relayedEntities);
                        syncOut.put("worldHours", worldTime.optDouble("worldHours", 8.5));
                        syncOut.put("weather", room.worldWeather.optString("currentState", "clear"));
                        broadcast("ENTITY_SYNC", playerId, syncOut, playerId);
                        break;
                    }
                    case "WORLD_SETTINGS_UPDATE": {
                        boolean isHost = playerId.equals(room.hostId);
                        if (payload.has("worldSettingsPermission") && isHost) {
                            String perm = payload.optString("worldSettingsPermission", "HOST_ONLY");
                            if ("HOST_ONLY".equals(perm) || "ALL_PLAYERS".equals(perm)) {
                                room.worldSettingsPermission = perm;
                            }
                        }
                        if (payload.has("friendlyFire") && isHost) {
                            room.friendlyFire = payload.optBoolean("friendlyFire", false);
                        }
                        if (!isHost && !"ALL_PLAYERS".equals(room.worldSettingsPermission)) {
                            JSONObject err = new JSONObject();
                            err.put("code", "FORBIDDEN_WORLD_SETTINGS");
                            err.put("message", "Host currently restricts world time and weather controls.");
                            sendTo(playerId, "ERROR", err);
                            return;
                        }
                        long now = System.currentTimeMillis();
                        materializeWorldTime(now);
                        boolean timeChanged = false;
                        if (payload.has("preset")) {
                            String preset = payload.optString("preset", "");
                            if ("sunrise".equals(preset)) { room.worldTime.put("worldHours", 6.0); room.worldTime.put("anchorServerMs", now); timeChanged = true; }
                            else if ("noon".equals(preset)) { room.worldTime.put("worldHours", 12.0); room.worldTime.put("anchorServerMs", now); timeChanged = true; }
                            else if ("sunset".equals(preset)) { room.worldTime.put("worldHours", 18.0); room.worldTime.put("anchorServerMs", now); timeChanged = true; }
                            else if ("midnight".equals(preset)) { room.worldTime.put("worldHours", 0.0); room.worldTime.put("anchorServerMs", now); timeChanged = true; }
                        }
                        if (payload.has("worldHours")) {
                            double wh = payload.optDouble("worldHours", Double.NaN);
                            if (!Double.isNaN(wh) && !Double.isInfinite(wh)) {
                                wh = ((wh % 24.0) + 24.0) % 24.0;
                                room.worldTime.put("worldHours", Math.round(wh * 1000.0) / 1000.0);
                                room.worldTime.put("anchorServerMs", now);
                                timeChanged = true;
                            }
                        }
                        if (payload.has("dayCount")) {
                            room.worldTime.put("dayCount", Math.max(1, payload.optInt("dayCount", 1)));
                            room.worldTime.put("anchorServerMs", now);
                            timeChanged = true;
                        }
                        if (payload.has("timeScale")) {
                            double ts = payload.optDouble("timeScale", 1.0);
                            if (!Double.isNaN(ts) && !Double.isInfinite(ts)) {
                                room.worldTime.put("timeScale", Math.max(0.0, Math.min(10.0, ts)));
                                room.worldTime.put("anchorServerMs", now);
                                timeChanged = true;
                            }
                        }
                        if (payload.has("paused")) {
                            room.worldTime.put("paused", payload.optBoolean("paused", false));
                            room.worldTime.put("anchorServerMs", now);
                            timeChanged = true;
                        }
                        if (payload.has("fullDayDurationSeconds")) {
                            double fd = payload.optDouble("fullDayDurationSeconds", 360.0);
                            if (!Double.isNaN(fd) && !Double.isInfinite(fd)) {
                                room.worldTime.put("fullDayDurationSeconds", Math.max(30.0, Math.min(1800.0, fd)));
                                room.worldTime.put("anchorServerMs", now);
                                timeChanged = true;
                            }
                        }
                        if (payload.has("weatherState")) {
                            String ws = payload.optString("weatherState", "clear");
                            room.worldWeather.put("currentState", ws);
                            room.worldWeather.put("targetState", ws);
                            room.worldWeather.put("startMs", now);
                            long dur = Math.max(30000L, Math.min(900000L, payload.optLong("durationMs", 240000L)));
                            room.worldWeather.put("durationMs", dur);
                            room.worldWeather.put("endMs", now + dur);
                        }
                        if (payload.has("targetWeatherState")) {
                            String tws = payload.optString("targetWeatherState", "clear");
                            room.worldWeather.put("targetState", tws);
                            room.worldWeather.put("startMs", now);
                            long dur = Math.max(30000L, Math.min(900000L, payload.optLong("durationMs", 240000L)));
                            room.worldWeather.put("durationMs", dur);
                            room.worldWeather.put("endMs", now + dur);
                        }
                        if (payload.has("weatherIntensity")) {
                            room.worldWeather.put("intensity", Math.max(0.0, Math.min(1.0, payload.optDouble("weatherIntensity", 0.0))));
                        }
                        if (payload.has("dynamicEnabled")) {
                            room.worldWeather.put("dynamicEnabled", payload.optBoolean("dynamicEnabled", true));
                        }
                        if (payload.has("transitionDurationSeconds")) {
                            room.worldWeather.put("transitionDurationSeconds", Math.max(2.0, Math.min(120.0, payload.optDouble("transitionDurationSeconds", 14.0))));
                        }
                        JSONObject wtOut = new JSONObject(room.worldTime.toString());
                        JSONObject wwOut = new JSONObject(room.worldWeather.toString());
                        JSONObject out = new JSONObject();
                        out.put("worldSettingsPermission", room.worldSettingsPermission);
                        out.put("friendlyFire", room.friendlyFire);
                        out.put("worldTime", wtOut);
                        out.put("worldWeather", wwOut);
                        out.put("triggerLightning", payload.optBoolean("triggerLightning", false));
                        out.put("serverTimestamp", now);
                        out.put("updatedBy", playerId);
                        broadcast("WORLD_SETTINGS_UPDATED", playerId, out, null);
                        if (timeChanged) {
                            JSONObject timeOut = new JSONObject();
                            timeOut.put("worldTime", wtOut);
                            timeOut.put("serverTimestamp", now);
                            timeOut.put("updatedBy", playerId);
                            broadcast("WORLD_TIME_CHANGED", playerId, timeOut, null);
                        }
                        break;
                    }
                    case "ENEMY_ATTACK_PLAYER": {
                        if (!"in-game".equals(room.status)) return;
                        if (!playerId.equals(room.hostId)) {
                            JSONObject err = new JSONObject();
                            err.put("code", "FORBIDDEN_HOST_ONLY");
                            err.put("message", "Only the room host can submit NPC/enemy attacks.");
                            sendTo(playerId, "ERROR", err);
                            return;
                        }
                        if ("creative".equals(room.worldType)) return;
                        String targetPlayerId = payload.optString("targetPlayerId", "");
                        String sourceId = payload.optString("sourceId", "");
                        double rawDamage = payload.optDouble("damage", Double.NaN);
                        if (targetPlayerId.isEmpty() || sourceId.isEmpty() || Double.isNaN(rawDamage)) return;
                        PlayerRecord targetPlayer = room.players.get(targetPlayerId);
                        if (targetPlayer == null || targetPlayer.isDead) return;

                        long now = System.currentTimeMillis();
                        long lastSrcHit = targetPlayer.lastEnemyAttackAtBySource.getOrDefault(sourceId, 0L);
                        if (now - lastSrcHit < 650L) return;

                        EntityRecord sourceEntity = room.entities.get(sourceId);
                        if (sourceEntity != null && sourceEntity.isDead) return;

                        String resolvedArchetype = sourceEntity != null
                                ? sourceEntity.archetype
                                : payload.optString("archetype", "default");
                        int maxArchetypeDamage = LAN_ENEMY_ATTACK_MAX_DAMAGE.getOrDefault(resolvedArchetype, 30);
                        int damage = Math.max(1, Math.min(maxArchetypeDamage, (int) Math.round(rawDamage)));

                        if (payload.has("x") && payload.has("z")) {
                            double ax = payload.optDouble("x", Double.NaN);
                            double az = payload.optDouble("z", Double.NaN);
                            if (!Double.isNaN(ax) && !Double.isNaN(az)) {
                                boolean isBossSource = (sourceEntity != null && sourceEntity.isBoss) || "ancient_guardian".equals(resolvedArchetype);
                                double maxReach = isBossSource ? 13.5 : 9.5;
                                if (Math.hypot(ax - targetPlayer.posX, az - targetPlayer.posZ) > maxReach) return;
                                if (sourceEntity != null) {
                                    sourceEntity.targetPlayerId = targetPlayerId;
                                    if (isBossSource) {
                                        syncBossEncounterFromEntity(sourceEntity, targetPlayerId, true, now);
                                    }
                                }
                            }
                        }

                        targetPlayer.lastEnemyAttackAtBySource.put(sourceId, now);
                        targetPlayer.health = Math.max(0, targetPlayer.health - damage);
                        targetPlayer.lastDamageAtMs = now;
                        if (targetPlayer.health <= 0) {
                            targetPlayer.isDead = true;
                            targetPlayer.reviveAtMs = now + 2000L;
                        }
                        if (targetPlayer.state != null) {
                            targetPlayer.state.put("health", targetPlayer.health);
                            targetPlayer.state.put("isDead", targetPlayer.isDead);
                        }
                        broadcast("PLAYER_VITALS", targetPlayerId, buildPlayerVitalsPayload(targetPlayer), null);
                        if (targetPlayer.isDead) {
                            releasePlayerTransportLocks(targetPlayerId);
                            JSONObject pd = new JSONObject();
                            pd.put("playerId", targetPlayerId);
                            pd.put("killerId", sourceId);
                            pd.put("displayName", targetPlayer.displayName);
                            pd.put("x", targetPlayer.posX);
                            pd.put("y", targetPlayer.posY);
                            pd.put("z", targetPlayer.posZ);
                            JSONObject env = new JSONObject();
                            env.put("event", "PLAYER_DIED");
                            env.put("data", pd);
                            env.put("actorId", playerId);
                            env.put("serverTimestamp", now);
                            broadcast("GAME_EVENT", playerId, env, null);
                        }
                        break;
                    }
                    case "REPAIR_WEAPONS": {
                        if (!"in-game".equals(room.status)) return;
                        double rawCost = payload.optDouble("costCoins", Double.NaN);
                        if (Double.isNaN(rawCost) || rawCost <= 0) return;
                        int cost = "creative".equals(room.worldType) ? 0 : Math.max(1, Math.min(500, (int) Math.round(rawCost)));
                        if (player.coins < cost) {
                            JSONObject err = new JSONObject();
                            err.put("code", "INSUFFICIENT_COINS");
                            err.put("message", "Not enough coins to repair weapons.");
                            sendTo(playerId, "ERROR", err);
                            return;
                        }
                        grantProgression(playerId, 0, -cost, "weapons_repaired");
                        break;
                    }
                    case "GAME_EVENT": {
                        String ev = payload.optString("event", "");
                        if (ev.isEmpty()) return;
                        if (ev.length() > 64) ev = ev.substring(0, 64);
                        JSONObject eventData = payload.optJSONObject("data");
                        if (eventData == null) eventData = new JSONObject();
                        long now = System.currentTimeMillis();

                        if ("player:character".equals(ev)) {
                            String reqChar = eventData.optString("characterId", "");
                            if (!ALLOWED_CHARACTER_IDS.contains(reqChar)) {
                                break;
                            }
                            player.characterId = reqChar;
                            if (player.state != null) {
                                player.state.put("characterId", reqChar);
                            }
                            JSONObject charOut = new JSONObject();
                            charOut.put("event", "player:character");
                            JSONObject charData = new JSONObject();
                            charData.put("characterId", reqChar);
                            charOut.put("data", charData);
                            charOut.put("actorId", playerId);
                            charOut.put("serverTimestamp", now);
                            broadcast("GAME_EVENT", playerId, charOut, playerId);
                            broadcast("ROOM_STATE", "server", buildRoomSnapshot(), null);
                            break;
                        }

                        if (!"in-game".equals(room.status)) return;

                        if ("player:damage-taken".equals(ev)) {
                            if ("creative".equals(room.worldType) || player.isDead) return;
                            if (now - player.lastDamageAtMs < 240L) return;
                            double rawAmount = eventData.optDouble("amount", 0.0);
                            if (Double.isNaN(rawAmount) || Double.isInfinite(rawAmount)) rawAmount = 0.0;
                            int clampedDamage = Math.max(1, Math.min(55, (int) Math.round(rawAmount)));
                            player.health = Math.max(0, player.health - clampedDamage);
                            player.lastDamageAtMs = now;
                            if (player.health <= 0) {
                                player.isDead = true;
                                player.reviveAtMs = now + 2000L;
                            }
                            if (player.state != null) {
                                player.state.put("health", player.health);
                                player.state.put("isDead", player.isDead);
                            }
                            broadcast("PLAYER_VITALS", playerId, buildPlayerVitalsPayload(player), null);
                            if (player.isDead) {
                                releasePlayerTransportLocks(playerId);
                                JSONObject pd = new JSONObject();
                                pd.put("playerId", playerId);
                                pd.put("displayName", player.displayName);
                                pd.put("x", player.posX);
                                pd.put("y", player.posY);
                                pd.put("z", player.posZ);
                                JSONObject out = new JSONObject();
                                out.put("event", "PLAYER_DIED");
                                out.put("data", pd);
                                out.put("actorId", playerId);
                                out.put("serverTimestamp", now);
                                broadcast("GAME_EVENT", playerId, out, null);
                            }
                            break;
                        }

                        if ("player:respawn".equals(ev)) {
                            double spawnX = 0;
                            double spawnY = 0;
                            double spawnZ = 4;
                            player.health = player.maxHealth;
                            player.isDead = false;
                            player.reviveAtMs = null;
                            player.posX = spawnX;
                            player.posY = spawnY;
                            player.posZ = spawnZ;
                            if (player.state != null) {
                                player.state.put("x", spawnX);
                                player.state.put("y", spawnY);
                                player.state.put("z", spawnZ);
                                player.state.put("health", player.health);
                                player.state.put("isDead", false);
                            }
                            broadcast("PLAYER_VITALS", playerId, buildPlayerVitalsPayload(player), null);
                            JSONObject corr = new JSONObject();
                            corr.put("x", spawnX);
                            corr.put("y", spawnY);
                            corr.put("z", spawnZ);
                            corr.put("yaw", player.posYaw);
                            corr.put("reason", "RESPAWN");
                            sendTo(playerId, "POSITION_CORRECTION", corr);
                            break;
                        }

                        if ("ARROW_FIRED".equals(ev)) {
                            if (player.isDead) return;
                            String weaponId = eventData.optString("weaponId", "");
                            if (weaponId.isEmpty()) weaponId = "hunter-bow";
                            WeaponSpec spec = resolveLanWeaponSpec(weaponId);
                            if (spec == null || !spec.isRanged) {
                                JSONObject err = new JSONObject();
                                err.put("code", "INVALID_WEAPON");
                                err.put("message", "Weapon is not a ranged projectile weapon.");
                                sendTo(playerId, "ERROR", err);
                                return;
                            }
                            if (now - player.lastAttackAtMs < (long) (spec.cooldownMs * 0.65)) {
                                JSONObject err = new JSONObject();
                                err.put("code", "WEAPON_COOLDOWN");
                                err.put("message", "Bow fire rate exceeds weapon cooldown.");
                                sendTo(playerId, "ERROR", err);
                                return;
                            }
                            double originX = eventData.has("originX") && !Double.isNaN(eventData.optDouble("originX", Double.NaN))
                                    ? eventData.optDouble("originX") : player.posX;
                            double originY = eventData.has("originY") && !Double.isNaN(eventData.optDouble("originY", Double.NaN))
                                    ? eventData.optDouble("originY") : (player.posY + 1.45);
                            double originZ = eventData.has("originZ") && !Double.isNaN(eventData.optDouble("originZ", Double.NaN))
                                    ? eventData.optDouble("originZ") : player.posZ;
                            if (Math.hypot(originX - player.posX, originZ - player.posZ) > 4.2
                                    || Math.abs(originY - (player.posY + 1.45)) > 3.5) {
                                JSONObject err = new JSONObject();
                                err.put("code", "INVALID_ORIGIN");
                                err.put("message", "Arrow launch origin too far from player position.");
                                sendTo(playerId, "ERROR", err);
                                return;
                            }
                            double rawDirX = eventData.optDouble("dirX", 0.0);
                            double rawDirY = eventData.optDouble("dirY", 0.0);
                            double rawDirZ = eventData.optDouble("dirZ", 1.0);
                            double dirLen = Math.sqrt(rawDirX * rawDirX + rawDirY * rawDirY + rawDirZ * rawDirZ);
                            if (Double.isNaN(rawDirX) || Double.isNaN(rawDirY) || Double.isNaN(rawDirZ) || dirLen < 0.5 || dirLen > 1.5) {
                                JSONObject err = new JSONObject();
                                err.put("code", "INVALID_DIRECTION");
                                err.put("message", "Projectile launch direction vector is invalid.");
                                sendTo(playerId, "ERROR", err);
                                return;
                            }
                            double dirX = Math.round((rawDirX / dirLen) * 1000.0) / 1000.0;
                            double dirY = Math.round((rawDirY / dirLen) * 1000.0) / 1000.0;
                            double dirZ = Math.round((rawDirZ / dirLen) * 1000.0) / 1000.0;
                            String arrowId = eventData.optString("arrowId", "");
                            if (arrowId.isEmpty()) arrowId = "arr_" + playerId + "_" + now;
                            if (arrowId.length() > 48) arrowId = arrowId.substring(0, 48);
                            if (room.activeArrows.containsKey(arrowId)) {
                                JSONObject err = new JSONObject();
                                err.put("code", "DUPLICATE_ARROW_ID");
                                err.put("message", "Arrow network ID already exists.");
                                sendTo(playerId, "ERROR", err);
                                return;
                            }
                            double charge = eventData.optDouble("bowCharge", 1.0);
                            if (Double.isNaN(charge) || Double.isInfinite(charge)) charge = 1.0;
                            charge = Math.max(0.0, Math.min(1.0, charge));
                            double speed = spec.minSpeed + charge * (spec.maxSpeed - spec.minSpeed);
                            double gravity = spec.gravity;
                            player.lastAttackAtMs = now;

                            if (room.activeArrows.size() > 160) {
                                List<String> expired = new ArrayList<>();
                                for (Map.Entry<String, ActiveArrowRecord> ae : room.activeArrows.entrySet()) {
                                    if (ae.getValue().consumed || now - ae.getValue().createdAtMs > 6000L) {
                                        expired.add(ae.getKey());
                                    }
                                }
                                for (String ek : expired) room.activeArrows.remove(ek);
                            }

                            ActiveArrowRecord ar = new ActiveArrowRecord();
                            ar.arrowId = arrowId;
                            ar.shooterId = playerId;
                            ar.weaponId = weaponId;
                            ar.charge = charge;
                            ar.originX = originX;
                            ar.originY = originY;
                            ar.originZ = originZ;
                            ar.dirX = dirX;
                            ar.dirY = dirY;
                            ar.dirZ = dirZ;
                            ar.speed = speed;
                            ar.gravity = gravity;
                            ar.createdAtMs = now;
                            ar.consumed = false;
                            room.activeArrows.put(arrowId, ar);

                            JSONObject outData = new JSONObject();
                            outData.put("arrowId", arrowId);
                            outData.put("shooterId", playerId);
                            outData.put("weaponId", weaponId);
                            outData.put("originX", originX);
                            outData.put("originY", originY);
                            outData.put("originZ", originZ);
                            outData.put("dirX", dirX);
                            outData.put("dirY", dirY);
                            outData.put("dirZ", dirZ);
                            outData.put("speed", speed);
                            outData.put("gravity", gravity);
                            outData.put("bowCharge", charge);
                            JSONObject out = new JSONObject();
                            out.put("event", "ARROW_FIRED");
                            out.put("data", outData);
                            out.put("actorId", playerId);
                            out.put("serverTimestamp", now);
                            broadcast("GAME_EVENT", playerId, out, null);
                            break;
                        }

                        if ("PROJECTILE_HIT".equals(ev)) {
                            if (player.isDead) return;
                            String arrowId = eventData.optString("arrowId", "");
                            ActiveArrowRecord arrow = room.activeArrows.get(arrowId);
                            if (arrow == null || arrow.consumed || !playerId.equals(arrow.shooterId)) {
                                JSONObject err = new JSONObject();
                                err.put("code", "INVALID_PROJECTILE");
                                err.put("message", "Arrow does not exist or already resolved.");
                                sendTo(playerId, "ERROR", err);
                                return;
                            }
                            if (now - arrow.createdAtMs > 6500L) {
                                room.activeArrows.remove(arrowId);
                                return;
                            }
                            WeaponSpec spec = resolveLanWeaponSpec(arrow.weaponId);
                            if (spec == null) {
                                room.activeArrows.remove(arrowId);
                                return;
                            }
                            double hitX = eventData.has("x") && !Double.isNaN(eventData.optDouble("x", Double.NaN))
                                    ? eventData.optDouble("x") : arrow.originX;
                            double hitY = eventData.has("y") && !Double.isNaN(eventData.optDouble("y", Double.NaN))
                                    ? eventData.optDouble("y") : arrow.originY;
                            double hitZ = eventData.has("z") && !Double.isNaN(eventData.optDouble("z", Double.NaN))
                                    ? eventData.optDouble("z") : arrow.originZ;
                            double fdx = hitX - arrow.originX;
                            double fdy = hitY - arrow.originY;
                            double fdz = hitZ - arrow.originZ;
                            double flightDist = Math.sqrt(fdx * fdx + fdy * fdy + fdz * fdz);
                            if (flightDist > spec.range + 10.0) {
                                JSONObject err = new JSONObject();
                                err.put("code", "OUT_OF_RANGE");
                                err.put("message", "Projectile hit exceeds maximum weapon range.");
                                sendTo(playerId, "ERROR", err);
                                return;
                            }
                            if (flightDist > 2.0) {
                                double tEst = flightDist / Math.max(8.0, arrow.speed);
                                double dx = hitX - arrow.originX;
                                double dy = hitY - arrow.originY + 0.5 * arrow.gravity * tEst * tEst;
                                double dz = hitZ - arrow.originZ;
                                double compLen = Math.sqrt(dx * dx + dy * dy + dz * dz);
                                if (compLen < 1e-6) compLen = 1.0;
                                double dot = (dx / compLen) * arrow.dirX + (dy / compLen) * arrow.dirY + (dz / compLen) * arrow.dirZ;
                                if (dot < 0.15) {
                                    arrow.consumed = true;
                                    room.activeArrows.remove(arrowId);
                                    JSONObject err = new JSONObject();
                                    err.put("code", "INVALID_PROJECTILE_TRAJECTORY");
                                    err.put("message", "Projectile impact point contradicts launch direction.");
                                    sendTo(playerId, "ERROR", err);
                                    return;
                                }
                            }
                            arrow.consumed = true;
                            room.activeArrows.remove(arrowId);

                            String targetKind = eventData.optString("targetKind", "world");
                            String targetId = eventData.optString("targetId", "");
                            if ("world".equals(targetKind) || targetId.isEmpty()) {
                                JSONObject pd = new JSONObject();
                                pd.put("arrowId", arrowId);
                                pd.put("shooterId", playerId);
                                pd.put("targetKind", "world");
                                pd.put("targetId", "");
                                pd.put("x", hitX);
                                pd.put("y", hitY);
                                pd.put("z", hitZ);
                                pd.put("isHeadshot", false);
                                JSONObject out = new JSONObject();
                                out.put("event", "PROJECTILE_HIT");
                                out.put("data", pd);
                                out.put("actorId", playerId);
                                out.put("serverTimestamp", now);
                                broadcast("GAME_EVENT", playerId, out, null);
                                break;
                            }

                            boolean isHeadshot = false;
                            if (eventData.optBoolean("isHeadshot", false)) {
                                double targetBaseY = 0;
                                if ("player".equals(targetKind)) {
                                    PlayerRecord tp = room.players.get(targetId);
                                    if (tp != null) targetBaseY = tp.posY;
                                } else {
                                    EntityRecord tracked = room.entities.get(targetId);
                                    if (tracked != null) targetBaseY = tracked.y;
                                }
                                isHeadshot = hitY >= targetBaseY + 0.9;
                            }
                            double baseDmg = spec.minDamage + arrow.charge * (spec.maxDamage - spec.minDamage);
                            int damage = Math.max(1, (int) Math.round(baseDmg * (isHeadshot ? spec.headshotMult : 1.0)));

                            boolean applied = applyAuthoritativeDamage(
                                    playerId,
                                    targetKind,
                                    targetId,
                                    eventData.optString("archetype", "default"),
                                    damage,
                                    isHeadshot,
                                    hitX,
                                    hitY,
                                    hitZ,
                                    now
                            );
                            if (applied) {
                                JSONObject pd = new JSONObject();
                                pd.put("arrowId", arrowId);
                                pd.put("shooterId", playerId);
                                pd.put("targetKind", targetKind);
                                pd.put("targetId", targetId);
                                pd.put("x", hitX);
                                pd.put("y", hitY);
                                pd.put("z", hitZ);
                                pd.put("isHeadshot", isHeadshot);
                                JSONObject out = new JSONObject();
                                out.put("event", "PROJECTILE_HIT");
                                out.put("data", pd);
                                out.put("actorId", playerId);
                                out.put("serverTimestamp", now);
                                broadcast("GAME_EVENT", playerId, out, null);
                            }
                            break;
                        }

                        if ("COMBAT_HIT".equals(ev)) {
                            if (player.isDead) {
                                JSONObject err = new JSONObject();
                                err.put("code", "PLAYER_DEAD");
                                err.put("message", "Downed players cannot attack.");
                                sendTo(playerId, "ERROR", err);
                                return;
                            }
                            String weaponId = eventData.optString("weaponId", "");
                            if (weaponId.isEmpty()) weaponId = "unarmed";
                            WeaponSpec spec = resolveLanWeaponSpec(weaponId);
                            if (spec == null || spec.isRanged) {
                                JSONObject err = new JSONObject();
                                err.put("code", "INVALID_WEAPON");
                                err.put("message", "Invalid melee weapon for COMBAT_HIT.");
                                sendTo(playerId, "ERROR", err);
                                return;
                            }
                            String targetKind = eventData.optString("targetKind", "");
                            String targetId = eventData.optString("targetId", "");
                            if ((!"enemy".equals(targetKind) && !"animal".equals(targetKind) && !"npc".equals(targetKind) && !"player".equals(targetKind))
                                    || targetId.isEmpty()) {
                                return;
                            }
                            String attackId = eventData.optString("attackId", "");
                            if (attackId.length() > 64) attackId = attackId.substring(0, 64);
                            boolean isSameSwingCleave = !attackId.isEmpty()
                                    && attackId.equals(player.lastSwingId)
                                    && weaponId.equals(player.lastSwingWeaponId)
                                    && now - player.lastSwingAtMs <= 320L
                                    && !player.lastSwingTargetIds.contains(targetId)
                                    && player.lastSwingTargetIds.size() < 4;
                            if (!isSameSwingCleave && now - player.lastAttackAtMs < (long) (spec.cooldownMs * 0.65)) {
                                JSONObject err = new JSONObject();
                                err.put("code", "WEAPON_COOLDOWN");
                                err.put("message", "Attack speed exceeds weapon cooldown.");
                                sendTo(playerId, "ERROR", err);
                                return;
                            }
                            double hitX = eventData.has("x") && !Double.isNaN(eventData.optDouble("x", Double.NaN))
                                    ? eventData.optDouble("x") : player.posX;
                            double hitY = eventData.has("y") && !Double.isNaN(eventData.optDouble("y", Double.NaN))
                                    ? eventData.optDouble("y") : player.posY;
                            double hitZ = eventData.has("z") && !Double.isNaN(eventData.optDouble("z", Double.NaN))
                                    ? eventData.optDouble("z") : player.posZ;
                            double distToTarget = Math.hypot(hitX - player.posX, hitZ - player.posZ);
                            if (distToTarget > spec.range + 3.4) {
                                JSONObject err = new JSONObject();
                                err.put("code", "OUT_OF_RANGE");
                                err.put("message", "Target is out of melee reach.");
                                sendTo(playerId, "ERROR", err);
                                return;
                            }
                            if (isSameSwingCleave) {
                                player.lastSwingTargetIds.add(targetId);
                            } else {
                                player.lastAttackAtMs = now;
                                player.lastSwingId = attackId.isEmpty() ? null : attackId;
                                player.lastSwingWeaponId = weaponId;
                                player.lastSwingAtMs = now;
                                player.lastSwingTargetIds.clear();
                                player.lastSwingTargetIds.add(targetId);
                            }
                            boolean isCrit = rng.nextDouble() < spec.critChance;
                            int damage = Math.max(1, (int) Math.round(spec.baseDamage * (isCrit ? spec.critMult : 1.0)));

                            applyAuthoritativeDamage(
                                    playerId,
                                    targetKind,
                                    targetId,
                                    eventData.optString("archetype", "default"),
                                    damage,
                                    isCrit,
                                    hitX,
                                    hitY,
                                    hitZ,
                                    now
                            );
                            break;
                        }

                        if ("MOUNT_REQUEST".equals(ev) || "DISMOUNT_REQUEST".equals(ev) || "ANIMAL_MOUNT_LOCK".equals(ev)) {
                            boolean isUnlock = "DISMOUNT_REQUEST".equals(ev)
                                    || ("ANIMAL_MOUNT_LOCK".equals(ev) && !eventData.optBoolean("locked", false));
                            String aid = eventData.optString("animalId", "").trim();
                            if (aid.length() > 64) aid = aid.substring(0, 64);
                            if (isUnlock) {
                                boolean released = releasePlayerTransportLocks(playerId, true);
                                if (released && validateLanExitPosition(room, player)) {
                                    JSONObject corr = new JSONObject();
                                    corr.put("x", player.posX);
                                    corr.put("y", player.posY);
                                    corr.put("z", player.posZ);
                                    corr.put("yaw", player.posYaw);
                                    corr.put("reason", "EXIT_CLEARANCE");
                                    sendTo(playerId, "POSITION_CORRECTION", corr);
                                }
                                break;
                            }
                            if (player.isDead) {
                                sendLanMountRejected(playerId, "animal", aid, "PLAYER_DEAD", 0, 0);
                                return;
                            }
                            if (aid.isEmpty()) return;

                            TransportSeatRef existingSeat = resolveLanPlayerTransportSeat(playerId);
                            if (existingSeat != null && (!"animal".equals(existingSeat.kind) || !aid.equals(existingSeat.targetId))) {
                                sendLanMountRejected(playerId, "animal", aid, "ALREADY_MOUNTED", 0, 0);
                                return;
                            }

                            JSONObject existingAnimal = room.tamedAnimals.get(aid);
                            JSONObject rec = existingAnimal != null ? existingAnimal : upsertLanTamedAnimal(aid, eventData, playerId);
                            if (rec == null) {
                                sendLanMountRejected(playerId, "animal", aid, "ANIMAL_NOT_FOUND", 0, 0);
                                return;
                            }
                            int cap = getLanAnimalSeatCapacity(rec.optString("species", ""));
                            if (cap <= 0) {
                                sendLanMountRejected(playerId, "animal", aid, "NOT_RIDEABLE", 0, 0);
                                return;
                            }
                            if ("young".equals(rec.optString("ageStage", "adult"))) {
                                sendLanMountRejected(playerId, "animal", aid, "ANIMAL_TOO_YOUNG", cap, 0);
                                return;
                            }
                            if (optNullableString(rec, "cartId") != null) {
                                sendLanMountRejected(playerId, "animal", aid, "ANIMAL_HITCHED_TO_CART", cap, 0);
                                return;
                            }
                            if (existingAnimal != null) {
                                double dist = Math.hypot(rec.optDouble("x", 0.0) - player.posX, rec.optDouble("z", 0.0) - player.posZ);
                                if (dist > 14.0) {
                                    sendLanMountRejected(playerId, "animal", aid, "TOO_FAR", cap, 0);
                                    return;
                                }
                            }

                            String[] seats = ensureLanAnimalSeats(rec);
                            int seatIdx = -1;
                            for (int i = 0; i < seats.length; i++) {
                                if (playerId.equals(seats[i])) {
                                    seatIdx = i;
                                    break;
                                }
                            }
                            boolean alreadySeatedHere = seatIdx != -1;
                            if (!alreadySeatedHere) {
                                int occupiedCount = 0;
                                for (int i = 0; i < seats.length; i++) {
                                    if (seats[i] != null && !seats[i].isEmpty()) {
                                        occupiedCount++;
                                    } else if (seatIdx == -1) {
                                        seatIdx = i;
                                    }
                                }
                                if (seatIdx == -1) {
                                    sendLanMountRejected(playerId, "animal", aid, "ANIMAL_FULL", cap, occupiedCount);
                                    return;
                                }
                                seats[seatIdx] = playerId;
                                if (seatIdx == 0 && playerId.equals(optNullableString(rec, "leaderPlayerId"))) {
                                    rec.put("leaderPlayerId", JSONObject.NULL);
                                }
                                if (room.activeLeashes.remove(aid) != null) {
                                    JSONObject ulData = new JSONObject();
                                    ulData.put("animalId", aid);
                                    JSONObject ulEnv = new JSONObject();
                                    ulEnv.put("event", "ANIMAL_UNLEASH_ONE");
                                    ulEnv.put("data", ulData);
                                    ulEnv.put("actorId", playerId);
                                    ulEnv.put("serverTimestamp", now);
                                    broadcast("GAME_EVENT", playerId, ulEnv, null);
                                }
                                writeLanAnimalSeats(rec, seats);
                            }

                            String seatRole = seatIdx == 0 ? "driver" : "passenger";
                            JSONObject acceptData = new JSONObject();
                            acceptData.put("targetKind", "animal");
                            acceptData.put("animalId", rec.optString("id", aid));
                            acceptData.put("species", rec.optString("species", ""));
                            acceptData.put("playerId", playerId);
                            acceptData.put("seatIndex", seatIdx);
                            acceptData.put("seatRole", seatRole);
                            acceptData.put("capacity", rec.optInt("capacity", cap));
                            String curDriver = optNullableString(rec, "driverPlayerId");
                            acceptData.put("driverPlayerId", curDriver != null ? curDriver : JSONObject.NULL);
                            JSONArray sa = rec.optJSONArray("seatAssignments");
                            acceptData.put("seatAssignmentsJson", sa != null ? sa.toString() : "[]");
                            acceptData.put("x", rec.optDouble("x", 0.0));
                            acceptData.put("y", rec.optDouble("y", 0.0));
                            acceptData.put("z", rec.optDouble("z", 0.0));
                            acceptData.put("yaw", rec.optDouble("yaw", 0.0));

                            JSONObject acceptEnv = new JSONObject();
                            acceptEnv.put("event", "MOUNT_ACCEPTED");
                            acceptEnv.put("data", acceptData);
                            acceptEnv.put("actorId", playerId);
                            acceptEnv.put("serverTimestamp", now);
                            broadcast("GAME_EVENT", playerId, acceptEnv, null);

                            if (!alreadySeatedHere && seatIdx > 0) {
                                JSONObject joinedEnv = new JSONObject();
                                joinedEnv.put("event", "PASSENGER_JOINED");
                                joinedEnv.put("data", new JSONObject(acceptData.toString()));
                                joinedEnv.put("actorId", playerId);
                                joinedEnv.put("serverTimestamp", now);
                                broadcast("GAME_EVENT", playerId, joinedEnv, null);
                            }
                            break;
                        }

                        if ("ANIMAL_LEASH_LOCK".equals(ev) && eventData.optBoolean("locked", false)) {
                            if (player.isDead) return;
                            String aid = eventData.optString("animalId", "").trim();
                            if (aid.length() > 64) aid = aid.substring(0, 64);
                            JSONObject rec = aid.isEmpty() ? null : room.tamedAnimals.get(aid);
                            if (rec != null) {
                                String[] seats = ensureLanAnimalSeats(rec);
                                boolean anyRider = false;
                                for (String s : seats) {
                                    if (s != null && !s.isEmpty()) { anyRider = true; break; }
                                }
                                if (anyRider) {
                                    JSONObject err = new JSONObject();
                                    err.put("code", "TRANSPORT_LOCKED");
                                    err.put("message", "Another explorer is already riding this animal.");
                                    sendTo(playerId, "ERROR", err);
                                    return;
                                }
                            }
                            JSONObject existingLeash = aid.isEmpty() ? null : room.activeLeashes.get(aid);
                            String existingLeader = optNullableString(rec, "leaderPlayerId");
                            if ((existingLeash != null && "PLAYER".equals(existingLeash.optString("sourceType", ""))
                                    && !playerId.equals(existingLeash.optString("sourceEntityId", "")))
                                    || (existingLeader != null && !playerId.equals(existingLeader))) {
                                JSONObject err = new JSONObject();
                                err.put("code", "TRANSPORT_LOCKED");
                                err.put("message", "Another explorer is already leading this animal.");
                                sendTo(playerId, "ERROR", err);
                                return;
                            }
                            if (!aid.isEmpty()) {
                                int heldCount = 0;
                                for (JSONObject l : room.activeLeashes.values()) {
                                    if (l != null && "PLAYER".equals(l.optString("sourceType", ""))
                                            && playerId.equals(l.optString("sourceEntityId", ""))
                                            && !aid.equals(l.optString("animalId", ""))) {
                                        heldCount++;
                                    }
                                }
                                if (heldCount >= 4) {
                                    JSONObject err = new JSONObject();
                                    err.put("code", "TRANSPORT_LOCKED");
                                    err.put("message", "Maximum number of simultaneously led animals reached.");
                                    sendTo(playerId, "ERROR", err);
                                    return;
                                }
                            }
                        } else if ("ANIMAL_TETHER_ANCHOR".equals(ev)) {
                            if (player.isDead) return;
                            String aid = eventData.optString("animalId", "").trim();
                            if (aid.length() > 64) aid = aid.substring(0, 64);
                            String anchorId = eventData.optString("sourceEntityId", "").trim();
                            if (anchorId.length() > 80) anchorId = anchorId.substring(0, 80);
                            if (aid.isEmpty() || anchorId.isEmpty()) return;
                            String rawType = eventData.optString("sourceType", "TREE");
                            String sourceType = ("POST".equals(rawType) || "FENCE".equals(rawType) || "OTHER_VALID_WORLD_ANCHOR".equals(rawType))
                                    ? rawType
                                    : "TREE";
                            JSONObject existingLeash = room.activeLeashes.get(aid);
                            if (existingLeash != null && "PLAYER".equals(existingLeash.optString("sourceType", ""))
                                    && !playerId.equals(existingLeash.optString("sourceEntityId", ""))) {
                                JSONObject err = new JSONObject();
                                err.put("code", "TRANSPORT_LOCKED");
                                err.put("message", "Another explorer is currently leading this animal.");
                                sendTo(playerId, "ERROR", err);
                                return;
                            }
                            int maxCap = Math.max(1, Math.min(8, eventData.optInt("maxAnimals", 6)));
                            if ("POST".equals(sourceType)) {
                                JSONObject post = room.tetherPosts.get(anchorId);
                                if (post == null) return;
                                maxCap = Math.max(1, post.optInt("maxAnimals", 4));
                            }
                            int currentOnAnchor = 0;
                            for (JSONObject l : room.activeLeashes.values()) {
                                if (l != null && !"PLAYER".equals(l.optString("sourceType", ""))
                                        && anchorId.equals(l.optString("sourceEntityId", ""))
                                        && !aid.equals(l.optString("animalId", ""))) {
                                    currentOnAnchor++;
                                }
                            }
                            if (currentOnAnchor >= maxCap) {
                                JSONObject err = new JSONObject();
                                err.put("code", "TRANSPORT_LOCKED");
                                err.put("message", "Tether anchor capacity reached.");
                                sendTo(playerId, "ERROR", err);
                                return;
                            }
                        } else if ("ANIMAL_UNLEASH_ONE".equals(ev)) {
                            String aid = eventData.optString("animalId", "").trim();
                            if (aid.length() > 64) aid = aid.substring(0, 64);
                            if (aid.isEmpty()) return;
                            JSONObject existingLeash = room.activeLeashes.get(aid);
                            if (existingLeash != null && "PLAYER".equals(existingLeash.optString("sourceType", ""))
                                    && !playerId.equals(existingLeash.optString("sourceEntityId", ""))) {
                                return;
                            }
                        } else if ("TETHER_POST_PLACE".equals(ev) || "TETHER_POST_REMOVE".equals(ev)) {
                            if (player.isDead) return;
                        } else if ("CART_ENTER_REQUEST".equals(ev) || "CART_EXIT_REQUEST".equals(ev) || "CART_DRIVER_LOCK".equals(ev)) {
                            boolean isExit = "CART_EXIT_REQUEST".equals(ev)
                                    || ("CART_DRIVER_LOCK".equals(ev) && !eventData.optBoolean("locked", false));
                            String cid = eventData.optString("cartId", "").trim();
                            if (cid.length() > 64) cid = cid.substring(0, 64);
                            if (isExit) {
                                boolean released = releasePlayerTransportLocks(playerId, true);
                                if (released && validateLanExitPosition(room, player)) {
                                    JSONObject corr = new JSONObject();
                                    corr.put("x", player.posX);
                                    corr.put("y", player.posY);
                                    corr.put("z", player.posZ);
                                    corr.put("yaw", player.posYaw);
                                    corr.put("reason", "EXIT_CLEARANCE");
                                    sendTo(playerId, "POSITION_CORRECTION", corr);
                                }
                                break;
                            }
                            if (player.isDead) {
                                sendLanMountRejected(playerId, "cart", cid, "PLAYER_DEAD", 0, 0);
                                return;
                            }
                            if (cid.isEmpty()) return;

                            TransportSeatRef existingSeat = resolveLanPlayerTransportSeat(playerId);
                            if (existingSeat != null && (!"cart".equals(existingSeat.kind) || !cid.equals(existingSeat.targetId))) {
                                sendLanMountRejected(playerId, "cart", cid, "ALREADY_MOUNTED", 0, 0);
                                return;
                            }

                            JSONObject cart = room.carts.get(cid);
                            if (cart == null) {
                                sendLanMountRejected(playerId, "cart", cid, "CART_NOT_FOUND", 0, 0);
                                return;
                            }
                            int cap = getLanCartSeatCapacity();
                            JSONArray hitchedArr = cart.optJSONArray("hitchedAnimalIds");
                            if (hitchedArr == null || hitchedArr.length() == 0) {
                                sendLanMountRejected(playerId, "cart", cid, "NO_PULLERS", cap, 0);
                                return;
                            }
                            double distToCart = Math.hypot(cart.optDouble("x", 0.0) - player.posX, cart.optDouble("z", 0.0) - player.posZ);
                            if (distToCart > 14.0) {
                                sendLanMountRejected(playerId, "cart", cid, "TOO_FAR", cap, 0);
                                return;
                            }

                            String[] seats = ensureLanCartSeats(cart);
                            int seatIdx = -1;
                            for (int i = 0; i < seats.length; i++) {
                                if (playerId.equals(seats[i])) {
                                    seatIdx = i;
                                    break;
                                }
                            }
                            boolean alreadySeatedHere = seatIdx != -1;
                            if (!alreadySeatedHere) {
                                int occupiedCount = 0;
                                for (int i = 0; i < seats.length; i++) {
                                    if (seats[i] != null && !seats[i].isEmpty()) {
                                        occupiedCount++;
                                    } else if (seatIdx == -1) {
                                        seatIdx = i;
                                    }
                                }
                                if (seatIdx == -1) {
                                    sendLanMountRejected(playerId, "cart", cid, "CART_FULL", cap, occupiedCount);
                                    return;
                                }
                                seats[seatIdx] = playerId;
                                writeLanCartSeats(cart, seats);
                            }

                            String seatRole = seatIdx == 0 ? "driver" : "passenger";
                            JSONObject enterData = new JSONObject();
                            enterData.put("targetKind", "cart");
                            enterData.put("cartId", cart.optString("id", cid));
                            enterData.put("sizeClass", cart.optString("sizeClass", "small"));
                            enterData.put("playerId", playerId);
                            enterData.put("seatIndex", seatIdx);
                            enterData.put("seatRole", seatRole);
                            enterData.put("capacity", cart.optInt("capacity", cap));
                            String curDriver = optNullableString(cart, "driverPlayerId");
                            enterData.put("driverPlayerId", curDriver != null ? curDriver : JSONObject.NULL);
                            JSONArray sa = cart.optJSONArray("seatAssignments");
                            enterData.put("seatAssignmentsJson", sa != null ? sa.toString() : "[]");
                            enterData.put("hitchedAnimalIdsJson", hitchedArr.toString());
                            enterData.put("x", cart.optDouble("x", 0.0));
                            enterData.put("y", cart.optDouble("y", 0.0));
                            enterData.put("z", cart.optDouble("z", 0.0));
                            enterData.put("yaw", cart.optDouble("yaw", 0.0));

                            JSONObject enterEnv = new JSONObject();
                            enterEnv.put("event", "CART_ENTERED");
                            enterEnv.put("data", enterData);
                            enterEnv.put("actorId", playerId);
                            enterEnv.put("serverTimestamp", now);
                            broadcast("GAME_EVENT", playerId, enterEnv, null);

                            if (!alreadySeatedHere && seatIdx > 0) {
                                JSONObject joinedEnv = new JSONObject();
                                joinedEnv.put("event", "PASSENGER_JOINED");
                                joinedEnv.put("data", new JSONObject(enterData.toString()));
                                joinedEnv.put("actorId", playerId);
                                joinedEnv.put("serverTimestamp", now);
                                broadcast("GAME_EVENT", playerId, joinedEnv, null);
                            }
                            break;
                        } else if ("TRANSPORT_VEHICLE_SYNC".equals(ev)) {
                            if (player.isDead) return;
                            String targetKind = "cart".equals(eventData.optString("targetKind", "")) ? "cart" : "animal";
                            String targetId = eventData.optString("targetId", "").trim();
                            if (targetId.length() > 64) targetId = targetId.substring(0, 64);
                            double vx = eventData.optDouble("x", Double.NaN);
                            double vy = eventData.optDouble("y", Double.NaN);
                            double vz = eventData.optDouble("z", Double.NaN);
                            double vyaw = eventData.optDouble("yaw", Double.NaN);
                            if (targetId.isEmpty() || Double.isNaN(vx) || Double.isInfinite(vx)
                                    || Double.isNaN(vy) || Double.isInfinite(vy)
                                    || Double.isNaN(vz) || Double.isInfinite(vz)
                                    || Double.isNaN(vyaw) || Double.isInfinite(vyaw)) {
                                return;
                            }
                            String syncKey = targetKind + ":" + targetId;
                            Long prevSyncAtObj = room.transportSyncAt.get(syncKey);
                            long prevSyncAtMs = prevSyncAtObj != null ? prevSyncAtObj.longValue() : 0L;
                            double validatedX = vx;
                            double validatedY = vy;
                            double validatedZ = vz;
                            boolean corrected = false;

                            if ("animal".equals(targetKind)) {
                                JSONObject animal = room.tamedAnimals.get(targetId);
                                if (animal == null) return;
                                ensureLanAnimalSeats(animal);
                                if (!playerId.equals(optNullableString(animal, "driverPlayerId"))) return;
                                double[] val = validateLanTransportSync(
                                        room,
                                        "animal",
                                        targetId,
                                        null,
                                        animal.optDouble("x", vx),
                                        animal.optDouble("y", vy),
                                        animal.optDouble("z", vz),
                                        prevSyncAtMs,
                                        vx,
                                        vy,
                                        vz,
                                        now);
                                validatedX = val[0];
                                validatedY = val[1];
                                validatedZ = val[2];
                                corrected = val[3] > 0.5;

                                animal.put("x", validatedX);
                                animal.put("y", validatedY);
                                animal.put("z", validatedZ);
                                animal.put("yaw", vyaw);
                                EntityRecord tracked = room.entities.get(targetId);
                                if (tracked != null) {
                                    tracked.x = validatedX;
                                    tracked.y = validatedY;
                                    tracked.z = validatedZ;
                                    tracked.yaw = vyaw;
                                    tracked.lastUpdatedAtMs = now;
                                }
                            } else {
                                JSONObject cart = room.carts.get(targetId);
                                if (cart == null) return;
                                ensureLanCartSeats(cart);
                                if (!playerId.equals(optNullableString(cart, "driverPlayerId"))) return;
                                double[] val = validateLanTransportSync(
                                        room,
                                        "cart",
                                        targetId,
                                        cart.optString("sizeClass", "small"),
                                        cart.optDouble("x", vx),
                                        cart.optDouble("y", vy),
                                        cart.optDouble("z", vz),
                                        prevSyncAtMs,
                                        vx,
                                        vy,
                                        vz,
                                        now);
                                validatedX = val[0];
                                validatedY = val[1];
                                validatedZ = val[2];
                                corrected = val[3] > 0.5;

                                cart.put("x", validatedX);
                                cart.put("y", validatedY);
                                cart.put("z", validatedZ);
                                cart.put("yaw", vyaw);
                            }

                            room.transportSyncAt.put(syncKey, now);
                            JSONObject sanitizedData = new JSONObject(eventData.toString());
                            sanitizedData.put("x", validatedX);
                            sanitizedData.put("y", validatedY);
                            sanitizedData.put("z", validatedZ);
                            sanitizedData.put("yaw", vyaw);

                            JSONObject syncEnv = new JSONObject();
                            syncEnv.put("event", ev);
                            syncEnv.put("data", sanitizedData);
                            syncEnv.put("actorId", playerId);
                            syncEnv.put("serverTimestamp", now);
                            broadcast("GAME_EVENT", playerId, syncEnv, playerId);

                            if (corrected && Math.hypot(validatedX - vx, validatedZ - vz) > 0.15) {
                                JSONObject corrData = new JSONObject(sanitizedData.toString());
                                corrData.put("authoritativeCorrection", true);
                                JSONObject corrEnv = new JSONObject();
                                corrEnv.put("event", ev);
                                corrEnv.put("data", corrData);
                                corrEnv.put("actorId", "server");
                                corrEnv.put("serverTimestamp", now);
                                sendTo(playerId, "GAME_EVENT", corrEnv);
                            }
                            break;
                        } else if ("CART_PACK".equals(ev)) {
                            String cid = eventData.optString("cartId", "").trim();
                            if (cid.length() > 64) cid = cid.substring(0, 64);
                            JSONObject cart = cid.isEmpty() ? null : room.carts.get(cid);
                            if (cart != null) {
                                String[] seats = ensureLanCartSeats(cart);
                                boolean anySeated = false;
                                for (String s : seats) {
                                    if (s != null && !s.isEmpty()) { anySeated = true; break; }
                                }
                                if (anySeated) {
                                    JSONObject err = new JSONObject();
                                    err.put("code", "TRANSPORT_LOCKED");
                                    err.put("message", "Another explorer is currently seated in this cart.");
                                    sendTo(playerId, "ERROR", err);
                                    return;
                                }
                                JSONArray inv = cart.optJSONArray("inventory");
                                if (inv != null) {
                                    for (int i = 0; i < inv.length(); i++) {
                                        JSONObject s = inv.optJSONObject(i);
                                        if (s != null && s.optInt("quantity", 0) > 0) {
                                            JSONObject err = new JSONObject();
                                            err.put("code", "CART_NOT_EMPTY");
                                            err.put("message", "Empty the cart cargo before packing it up.");
                                            sendTo(playerId, "ERROR", err);
                                            return;
                                        }
                                    }
                                }
                            }
                        } else if ("CART_HITCH".equals(ev)) {
                            String cid = eventData.optString("cartId", "").trim();
                            String aid = eventData.optString("animalId", "").trim();
                            if (cid.length() > 64) cid = cid.substring(0, 64);
                            if (aid.length() > 64) aid = aid.substring(0, 64);
                            JSONObject cart = cid.isEmpty() ? null : room.carts.get(cid);
                            if (cart != null && !aid.isEmpty()) {
                                String cartSize = cart.optString("sizeClass", "small");
                                int reqPullers = getLanCartRequiredPullers(cartSize);
                                int maxPullers = getLanCartMaxPullers(cartSize);
                                boolean hitched = eventData.optBoolean("hitched", false);
                                if (hitched) {
                                    JSONObject existingAnimal = room.tamedAnimals.get(aid);
                                    if (existingAnimal != null) {
                                        String[] animalSeats = ensureLanAnimalSeats(existingAnimal);
                                        boolean anyRider = false;
                                        for (String s : animalSeats) {
                                            if (s != null && !s.isEmpty()) { anyRider = true; break; }
                                        }
                                        if (anyRider) {
                                            JSONObject err = new JSONObject();
                                            err.put("code", "TRANSPORT_LOCKED");
                                            err.put("message", "Cannot hitch an animal that currently has a rider.");
                                            sendTo(playerId, "ERROR", err);
                                            return;
                                        }
                                    }
                                    JSONArray hitchedArr = cart.optJSONArray("hitchedAnimalIds");
                                    boolean already = false;
                                    int curCount = hitchedArr != null ? hitchedArr.length() : 0;
                                    if (hitchedArr != null) {
                                        for (int i = 0; i < hitchedArr.length(); i++) {
                                            if (aid.equals(hitchedArr.optString(i, ""))) {
                                                already = true;
                                                break;
                                            }
                                        }
                                    }
                                    if (!already && curCount >= maxPullers) {
                                        JSONObject err = new JSONObject();
                                        err.put("code", "CART_FULL");
                                        err.put("message", "Cart harness slots are already full.");
                                        sendTo(playerId, "ERROR", err);
                                        return;
                                    }
                                }
                                recordWorldStateGameEvent(ev, eventData, playerId, now);

                                JSONObject out = new JSONObject();
                                out.put("event", ev);
                                out.put("data", eventData);
                                out.put("actorId", playerId);
                                out.put("serverTimestamp", now);
                                broadcast("GAME_EVENT", playerId, out, playerId);

                                JSONArray updatedHitched = cart.optJSONArray("hitchedAnimalIds");
                                JSONObject attData = new JSONObject();
                                attData.put("cartId", cid);
                                attData.put("animalId", aid);
                                attData.put("hitched", hitched);
                                attData.put("hitchedAnimalIdsJson", updatedHitched != null ? updatedHitched.toString() : "[]");
                                attData.put("requiredAnimalCount", reqPullers);
                                attData.put("maxPullers", maxPullers);
                                JSONObject attEnv = new JSONObject();
                                attEnv.put("event", "CART_ATTACHMENT_CHANGED");
                                attEnv.put("data", attData);
                                attEnv.put("actorId", playerId);
                                attEnv.put("serverTimestamp", now);
                                broadcast("GAME_EVENT", playerId, attEnv, null);
                                break;
                            }
                        } else if ("ANIMAL_RENAME".equals(ev)) {
                            String aid = eventData.optString("animalId", "").trim();
                            if (aid.length() > 64) aid = aid.substring(0, 64);
                            JSONObject existingAnimal = aid.isEmpty() ? null : room.tamedAnimals.get(aid);
                            String restoredName = existingAnimal != null ? optNullableString(existingAnimal, "customName") : null;
                            String rejectReason = null;

                            if (player.isDead || aid.isEmpty()) {
                                rejectReason = player.isDead ? "PLAYER_DEAD" : "INVALID_ANIMAL";
                            } else if (existingAnimal != null) {
                                String ownership = existingAnimal.optString("ownershipState", "wild");
                                String ownerId = optNullableString(existingAnimal, "ownerPlayerId");
                                if (ownership.isEmpty() || "wild".equals(ownership)) {
                                    rejectReason = "wild";
                                } else if (!playerId.equals(ownerId)) {
                                    rejectReason = "not_owner";
                                } else {
                                    double dist = Math.hypot(
                                            existingAnimal.optDouble("x", 0.0) - player.posX,
                                            existingAnimal.optDouble("z", 0.0) - player.posZ
                                    );
                                    if (dist > 14.0) {
                                        rejectReason = "too_far";
                                    }
                                }
                            } else {
                                String incomingOwnership = eventData.optString("ownershipState", "wild");
                                String incomingOwner = optNullableString(eventData, "ownerPlayerId");
                                if (incomingOwnership.isEmpty() || "wild".equals(incomingOwnership)) {
                                    rejectReason = "wild";
                                } else if (!playerId.equals(incomingOwner)) {
                                    rejectReason = "not_owner";
                                }
                            }

                            boolean isClear = eventData.optBoolean("clear", false) || eventData.isNull("customName");
                            String validatedName = null;
                            if (rejectReason == null && !isClear) {
                                validatedName = sanitizeAndValidateAnimalName(eventData.isNull("customName") ? null : eventData.optString("customName", ""));
                                if (validatedName == null) {
                                    rejectReason = "invalid_chars";
                                }
                            }

                            if (rejectReason != null) {
                                JSONObject rejData = new JSONObject();
                                rejData.put("animalId", aid);
                                rejData.put("reason", rejectReason);
                                rejData.put("restoredName", restoredName != null ? restoredName : JSONObject.NULL);
                                JSONObject rejEnv = new JSONObject();
                                rejEnv.put("event", "ANIMAL_RENAME_REJECTED");
                                rejEnv.put("data", rejData);
                                rejEnv.put("actorId", playerId);
                                rejEnv.put("serverTimestamp", now);
                                sendTo(playerId, "GAME_EVENT", rejEnv);
                                return;
                            }

                            JSONObject rec = existingAnimal != null ? existingAnimal : upsertLanTamedAnimal(aid, eventData, playerId);
                            if (rec == null) {
                                JSONObject rejData = new JSONObject();
                                rejData.put("animalId", aid);
                                rejData.put("reason", "INVALID_ANIMAL");
                                rejData.put("restoredName", restoredName != null ? restoredName : JSONObject.NULL);
                                JSONObject rejEnv = new JSONObject();
                                rejEnv.put("event", "ANIMAL_RENAME_REJECTED");
                                rejEnv.put("data", rejData);
                                rejEnv.put("actorId", playerId);
                                rejEnv.put("serverTimestamp", now);
                                sendTo(playerId, "GAME_EVENT", rejEnv);
                                return;
                            }

                            if (isClear) {
                                rec.remove("customName");
                            } else {
                                rec.put("customName", validatedName);
                            }

                            JSONObject renameOutData = new JSONObject();
                            renameOutData.put("animalId", rec.optString("id", aid));
                            renameOutData.put("species", rec.optString("species", ""));
                            renameOutData.put("customName", isClear ? JSONObject.NULL : validatedName);
                            renameOutData.put("clear", isClear);
                            JSONObject renameEnv = new JSONObject();
                            renameEnv.put("event", "ANIMAL_RENAME");
                            renameEnv.put("data", renameOutData);
                            renameEnv.put("actorId", playerId);
                            renameEnv.put("serverTimestamp", now);
                            broadcast("GAME_EVENT", playerId, renameEnv, playerId);
                            break;
                        } else if ("DOG_COMMAND".equals(ev)) {
                            if (player.isDead) return;
                            String rawCmd = eventData.optString("command", "").trim();
                            boolean applyToAll = eventData.optBoolean("applyToAll", false);
                            boolean validBatch = "follow".equals(rawCmd) || "sit".equals(rawCmd) || "stay".equals(rawCmd);
                            boolean validSingle = validBatch || "guard_location".equals(rawCmd) || "guard_animals".equals(rawCmd)
                                    || "attack_target".equals(rawCmd) || "stop_attacking".equals(rawCmd) || "return_to_owner".equals(rawCmd);
                            if (applyToAll) {
                                if (!validBatch) return;
                                for (JSONObject rec : room.tamedAnimals.values()) {
                                    if ("dog".equals(rec.optString("species", "")) && playerId.equals(optNullableString(rec, "ownerPlayerId"))) {
                                        rec.put("companionCommand", rawCmd);
                                        rec.put("priorCompanionCommand", rawCmd);
                                    }
                                }
                                JSONObject outData = new JSONObject();
                                outData.put("dogId", "*");
                                outData.put("command", rawCmd);
                                outData.put("applyToAll", true);
                                outData.put("ownerPlayerId", playerId);
                                JSONObject env = new JSONObject();
                                env.put("event", "DOG_COMMAND");
                                env.put("data", outData);
                                env.put("actorId", playerId);
                                env.put("serverTimestamp", now);
                                broadcast("GAME_EVENT", playerId, env, playerId);
                                break;
                            }
                            if (!validSingle) return;
                            String dogId = eventData.optString("dogId", "").trim();
                            if (dogId.length() > 64) dogId = dogId.substring(0, 64);
                            JSONObject rec = dogId.isEmpty() ? null : room.tamedAnimals.get(dogId);
                            if (rec == null || !"dog".equals(rec.optString("species", ""))
                                    || "wild".equals(rec.optString("ownershipState", "wild"))
                                    || !playerId.equals(optNullableString(rec, "ownerPlayerId"))) {
                                JSONObject err = new JSONObject();
                                err.put("code", "FORBIDDEN_NOT_OWNER");
                                err.put("message", "Only the owner can command this companion dog.");
                                sendTo(playerId, "ERROR", err);
                                return;
                            }
                            if (validBatch || "guard_location".equals(rawCmd) || "guard_animals".equals(rawCmd)) {
                                rec.put("companionCommand", rawCmd);
                                rec.put("priorCompanionCommand", rawCmd);
                                if (eventData.has("guardX") && eventData.has("guardZ")) {
                                    JSONObject ga = new JSONObject();
                                    ga.put("x", eventData.optDouble("guardX", 0.0));
                                    ga.put("y", eventData.optDouble("guardY", 0.0));
                                    ga.put("z", eventData.optDouble("guardZ", 0.0));
                                    ga.put("radius", eventData.optDouble("guardRadius", 12.0));
                                    rec.put("guardAnchor", ga);
                                }
                                if ("guard_animals".equals(rawCmd) && eventData.has("guardTargetAnimalId") && !eventData.isNull("guardTargetAnimalId")) {
                                    String gt = eventData.optString("guardTargetAnimalId", "");
                                    rec.put("guardTargetAnimalId", gt.length() > 64 ? gt.substring(0, 64) : gt);
                                } else {
                                    rec.put("guardTargetAnimalId", JSONObject.NULL);
                                }
                            } else if ("attack_target".equals(rawCmd)) {
                                String cur = rec.optString("companionCommand", "follow");
                                if (!"attack_target".equals(cur) && !"none".equals(cur)) {
                                    rec.put("priorCompanionCommand", cur);
                                }
                                rec.put("companionCommand", "attack_target");
                            } else if ("stop_attacking".equals(rawCmd)) {
                                rec.put("companionCommand", rec.optString("priorCompanionCommand", "follow"));
                            } else if ("return_to_owner".equals(rawCmd)) {
                                rec.put("companionCommand", "follow");
                                rec.put("priorCompanionCommand", "follow");
                                rec.put("guardAnchor", JSONObject.NULL);
                                rec.put("guardTargetAnimalId", JSONObject.NULL);
                            }
                            JSONObject outData = new JSONObject(eventData.toString());
                            outData.put("dogId", rec.optString("id", dogId));
                            outData.put("command", rawCmd);
                            outData.put("applyToAll", false);
                            outData.put("ownerPlayerId", playerId);
                            JSONObject env = new JSONObject();
                            env.put("event", "DOG_COMMAND");
                            env.put("data", outData);
                            env.put("actorId", playerId);
                            env.put("serverTimestamp", now);
                            broadcast("GAME_EVENT", playerId, env, playerId);
                            break;
                        } else if ("COMPANION_COMBAT_HIT".equals(ev)) {
                            if (!playerId.equals(room.hostId)) return;
                            String dogId = eventData.optString("dogId", "").trim();
                            if (dogId.length() > 64) dogId = dogId.substring(0, 64);
                            String targetKind = eventData.optString("targetKind", "");
                            String targetId = eventData.optString("targetId", "").trim();
                            if (targetId.length() > 64) targetId = targetId.substring(0, 64);
                            if (dogId.isEmpty() || targetId.isEmpty() || (!"enemy".equals(targetKind) && !"animal".equals(targetKind))) return;
                            JSONObject dogRec = room.tamedAnimals.get(dogId);
                            if (dogRec == null || !"dog".equals(dogRec.optString("species", "")) || "wild".equals(dogRec.optString("ownershipState", "wild"))) return;
                            if ("animal".equals(targetKind) && room.tamedAnimals.containsKey(targetId)) return;
                            double hitX = eventData.has("x") ? eventData.optDouble("x", dogRec.optDouble("x", 0.0)) : dogRec.optDouble("x", 0.0);
                            double hitY = eventData.has("y") ? eventData.optDouble("y", dogRec.optDouble("y", 0.0)) : dogRec.optDouble("y", 0.0);
                            double hitZ = eventData.has("z") ? eventData.optDouble("z", dogRec.optDouble("z", 0.0)) : dogRec.optDouble("z", 0.0);
                            EntityRecord dogEnt = room.entities.get(dogId);
                            double refX = dogEnt != null ? dogEnt.x : dogRec.optDouble("x", 0.0);
                            double refZ = dogEnt != null ? dogEnt.z : dogRec.optDouble("z", 0.0);
                            if (Math.hypot(hitX - refX, hitZ - refZ) > 9.5) return;
                            String ownerPid = optNullableString(dogRec, "ownerPlayerId");
                            String creditPlayerId = (ownerPid != null && room.players.containsKey(ownerPid)) ? ownerPid : playerId;
                            applyAuthoritativeDamage(
                                    creditPlayerId,
                                    targetKind,
                                    targetId,
                                    eventData.optString("archetype", "default"),
                                    14,
                                    false,
                                    hitX,
                                    hitY,
                                    hitZ,
                                    now
                            );
                            break;
                        } else if ("COMPANION_DAMAGED".equals(ev)) {
                            if (!playerId.equals(room.hostId)) return;
                            String dogId = eventData.optString("dogId", "").trim();
                            if (dogId.length() > 64) dogId = dogId.substring(0, 64);
                            if (dogId.isEmpty()) return;
                            JSONObject dogRec = room.tamedAnimals.get(dogId);
                            if (dogRec == null || !"dog".equals(dogRec.optString("species", ""))) return;
                            int maxHp = Math.max(1, eventData.optInt("maxHp", 72));
                            int hp = Math.max(0, Math.min(maxHp, eventData.optInt("hp", dogRec.optInt("hp", 72))));
                            boolean killed = eventData.optBoolean("killed", false) || hp <= 0;
                            int fallbackDelta = Math.max(1, dogRec.optInt("hp", maxHp) - hp);
                            int rawDelta = eventData.has("hitDelta")
                                    ? eventData.optInt("hitDelta", fallbackDelta)
                                    : eventData.optInt("damage", fallbackDelta);
                            int damage = Math.max(1, Math.min(maxHp, rawDelta));
                            double hitX = eventData.has("x") ? eventData.optDouble("x", dogRec.optDouble("x", 0.0)) : dogRec.optDouble("x", 0.0);
                            double hitY = eventData.has("y") ? eventData.optDouble("y", dogRec.optDouble("y", 0.0)) : dogRec.optDouble("y", 0.0);
                            double hitZ = eventData.has("z") ? eventData.optDouble("z", dogRec.optDouble("z", 0.0)) : dogRec.optDouble("z", 0.0);
                            dogRec.put("hp", hp);
                            EntityRecord tracked = room.entities.get(dogId);
                            if (tracked != null) {
                                tracked.hp = hp;
                                tracked.isDead = killed;
                                if (killed) tracked.diedAtMs = now;
                            }
                            if (killed) {
                                room.tamedAnimals.remove(dogId);
                            }
                            JSONObject dmgData = new JSONObject();
                            dmgData.put("targetId", dogId);
                            dmgData.put("archetype", "dog");
                            dmgData.put("attackerId", "");
                            dmgData.put("damage", damage);
                            dmgData.put("hp", hp);
                            dmgData.put("maxHp", maxHp);
                            dmgData.put("isCrit", false);
                            dmgData.put("x", hitX);
                            dmgData.put("y", hitY);
                            dmgData.put("z", hitZ);
                            JSONObject dmgEnv = new JSONObject();
                            dmgEnv.put("event", "ANIMAL_DAMAGED");
                            dmgEnv.put("data", dmgData);
                            dmgEnv.put("actorId", playerId);
                            dmgEnv.put("serverTimestamp", now);
                            broadcast("GAME_EVENT", playerId, dmgEnv, null);
                            if (killed) {
                                JSONObject deadData = new JSONObject();
                                deadData.put("targetId", dogId);
                                deadData.put("archetype", "dog");
                                deadData.put("killerId", "");
                                deadData.put("x", hitX);
                                deadData.put("y", hitY);
                                deadData.put("z", hitZ);
                                JSONObject deadEnv = new JSONObject();
                                deadEnv.put("event", "ANIMAL_DIED");
                                deadEnv.put("data", deadData);
                                deadEnv.put("actorId", playerId);
                                deadEnv.put("serverTimestamp", now);
                                broadcast("GAME_EVENT", playerId, deadEnv, null);
                            }
                            break;
                        }

                        recordWorldStateGameEvent(ev, eventData, playerId, now);

                        JSONObject out = new JSONObject();
                        out.put("event", ev);
                        out.put("data", eventData);
                        out.put("actorId", playerId);
                        out.put("serverTimestamp", now);
                        broadcast("GAME_EVENT", playerId, out, playerId);
                        break;
                    }
                    case "ROOM_CHAT": {
                        String text = sanitizeText(payload.optString("message", ""), 240, "");
                        if (text.isEmpty()) return;
                        JSONObject chatMsg = new JSONObject();
                        chatMsg.put("id", randomId("chat", 6));
                        chatMsg.put("playerId", playerId);
                        chatMsg.put("playerName", player.displayName);
                        chatMsg.put("message", text);
                        chatMsg.put("timestamp", System.currentTimeMillis());
                        chatHistory.add(chatMsg);
                        if (chatHistory.size() > 40) chatHistory.remove(0);
                        broadcast("ROOM_CHAT", playerId, chatMsg, null);
                        break;
                    }
                    case "PARTY_CREATE": {
                        if (player.partyId != null && room.parties.containsKey(player.partyId)) {
                            sendTo(playerId, "PARTY_STATE", buildPartySnapshotForPlayer(playerId));
                            break;
                        }
                        long now = System.currentTimeMillis();
                        PartyRecord party = new PartyRecord();
                        party.partyId = randomId("party", 6);
                        party.roomId = room.roomId;
                        party.leaderPlayerId = playerId;
                        party.createdAt = now;
                        party.memberIds.add(playerId);
                        room.parties.put(party.partyId, party);
                        player.partyId = party.partyId;
                        player.partyReady = true;
                        player.partyJoinedAt = now;
                        broadcastAllPartyStates();
                        broadcast("ROOM_STATE", "server", buildRoomSnapshot(), null);
                        break;
                    }
                    case "PARTY_INVITE": {
                        PlayerRecord target = null;
                        String targetId = payload.optString("targetPlayerId", "");
                        String targetName = payload.optString("targetPlayerName", "").trim();
                        if (!targetId.isEmpty()) {
                            target = room.players.get(targetId);
                        } else if (!targetName.isEmpty()) {
                            for (PlayerRecord pr : room.players.values()) {
                                if (pr.displayName.equalsIgnoreCase(targetName)) {
                                    target = pr;
                                    break;
                                }
                            }
                        }
                        if (target == null || target.playerId.equals(playerId)) return;
                        long now = System.currentTimeMillis();
                        PartyRecord party = player.partyId != null ? room.parties.get(player.partyId) : null;
                        if (party == null) {
                            party = new PartyRecord();
                            party.partyId = randomId("party", 6);
                            party.roomId = room.roomId;
                            party.leaderPlayerId = playerId;
                            party.createdAt = now;
                            party.memberIds.add(playerId);
                            room.parties.put(party.partyId, party);
                            player.partyId = party.partyId;
                            player.partyReady = true;
                            player.partyJoinedAt = now;
                        }
                        if (!playerId.equals(party.leaderPlayerId)) {
                            JSONObject err = new JSONObject();
                            err.put("code", "FORBIDDEN_PARTY_LEADER");
                            err.put("message", "Only the party leader can invite players.");
                            sendTo(playerId, "ERROR", err);
                            return;
                        }
                        if (party.memberIds.size() >= MAX_LAN_PLAYERS) {
                            JSONObject err = new JSONObject();
                            err.put("code", "PARTY_FULL");
                            err.put("message", "Party is full.");
                            sendTo(playerId, "ERROR", err);
                            return;
                        }
                        if (party.memberIds.contains(target.playerId)) return;
                        for (PartyInviteRecord existing : room.partyInvites.values()) {
                            if ("pending".equals(existing.status) && party.partyId.equals(existing.partyId) && target.playerId.equals(existing.toPlayerId)) {
                                JSONObject err = new JSONObject();
                                err.put("code", "DUPLICATE_PARTY_INVITE");
                                err.put("message", "Invite already sent to this player.");
                                sendTo(playerId, "ERROR", err);
                                return;
                            }
                        }
                        PartyInviteRecord inv = new PartyInviteRecord();
                        inv.inviteId = randomId("pinv", 6);
                        inv.partyId = party.partyId;
                        inv.roomId = room.roomId;
                        inv.fromPlayerId = playerId;
                        inv.fromPlayerName = player.displayName;
                        inv.toPlayerId = target.playerId;
                        inv.toPlayerName = target.displayName;
                        inv.createdAt = now;
                        inv.status = "pending";
                        room.partyInvites.put(inv.inviteId, inv);
                        sendTo(target.playerId, "PARTY_INVITE_RECEIVED", serializePartyInvite(inv));
                        broadcastAllPartyStates();
                        broadcast("ROOM_STATE", "server", buildRoomSnapshot(), null);
                        break;
                    }
                    case "PARTY_ACCEPT_INVITE": {
                        String inviteId = payload.optString("inviteId", "");
                        PartyInviteRecord inv = room.partyInvites.get(inviteId);
                        if (inv == null || !"pending".equals(inv.status) || !playerId.equals(inv.toPlayerId)) return;
                        PartyRecord party = room.parties.get(inv.partyId);
                        if (party == null) {
                            room.partyInvites.remove(inviteId);
                            broadcastAllPartyStates();
                            return;
                        }
                        if (party.memberIds.size() >= MAX_LAN_PLAYERS) {
                            JSONObject err = new JSONObject();
                            err.put("code", "PARTY_FULL");
                            err.put("message", "Party is full.");
                            sendTo(playerId, "ERROR", err);
                            return;
                        }
                        if (player.partyId != null && !player.partyId.equals(party.partyId)) {
                            removePlayerFromParty(playerId);
                        }
                        room.partyInvites.remove(inviteId);
                        if (!party.memberIds.contains(playerId)) party.memberIds.add(playerId);
                        player.partyId = party.partyId;
                        player.partyReady = false;
                        player.partyJoinedAt = System.currentTimeMillis();
                        broadcastAllPartyStates();
                        broadcast("ROOM_STATE", "server", buildRoomSnapshot(), null);
                        break;
                    }
                    case "PARTY_DECLINE_INVITE": {
                        String inviteId = payload.optString("inviteId", "");
                        PartyInviteRecord inv = room.partyInvites.get(inviteId);
                        if (inv == null || !playerId.equals(inv.toPlayerId)) return;
                        room.partyInvites.remove(inviteId);
                        broadcastAllPartyStates();
                        break;
                    }
                    case "PARTY_LEAVE": {
                        removePlayerFromParty(playerId);
                        broadcastAllPartyStates();
                        broadcast("ROOM_STATE", "server", buildRoomSnapshot(), null);
                        break;
                    }
                    case "PARTY_KICK": {
                        String targetId = payload.optString("targetPlayerId", "");
                        if (targetId.isEmpty() || targetId.equals(playerId) || player.partyId == null) return;
                        PartyRecord party = room.parties.get(player.partyId);
                        if (party == null || !playerId.equals(party.leaderPlayerId) || !party.memberIds.contains(targetId)) return;
                        removePlayerFromParty(targetId);
                        broadcastAllPartyStates();
                        broadcast("ROOM_STATE", "server", buildRoomSnapshot(), null);
                        break;
                    }
                    case "PARTY_TRANSFER_LEADER": {
                        String targetId = payload.optString("targetPlayerId", "");
                        if (targetId.isEmpty() || player.partyId == null) return;
                        PartyRecord party = room.parties.get(player.partyId);
                        if (party == null || !playerId.equals(party.leaderPlayerId) || !party.memberIds.contains(targetId)) return;
                        party.leaderPlayerId = targetId;
                        broadcastAllPartyStates();
                        break;
                    }
                    case "PARTY_SET_READY": {
                        if (player.partyId == null) return;
                        player.partyReady = payload.optBoolean("ready", false);
                        broadcastAllPartyStates();
                        break;
                    }
                    case "PARTY_START_OBJECTIVE": {
                        if (player.partyId == null) return;
                        PartyRecord party = room.parties.get(player.partyId);
                        if (party == null || !playerId.equals(party.leaderPlayerId)) return;
                        JSONObject obj = new JSONObject();
                        obj.put("objectiveId", randomId("pobj", 6));
                        obj.put("partyId", party.partyId);
                        obj.put("type", payload.optString("type", "explore"));
                        obj.put("title", sanitizeText(payload.optString("title", "Team Objective"), 64, "Team Objective"));
                        if (payload.has("targetId")) obj.put("targetId", payload.optString("targetId"));
                        if (payload.has("targetX")) obj.put("targetX", payload.optDouble("targetX", 0));
                        if (payload.has("targetZ")) obj.put("targetZ", payload.optDouble("targetZ", 0));
                        obj.put("targetCount", Math.max(1, payload.optInt("targetCount", 1)));
                        obj.put("currentCount", 0);
                        obj.put("status", "active");
                        obj.put("startedAt", System.currentTimeMillis());
                        obj.put("contributions", new JSONObject());
                        obj.put("rewardsByPlayer", new JSONObject());
                        party.activeObjective = obj;
                        for (String memberId : party.memberIds) {
                            sendTo(memberId, "PARTY_OBJECTIVE_UPDATED", obj);
                        }
                        broadcastAllPartyStates();
                        break;
                    }
                    case "PARTY_CANCEL_OBJECTIVE": {
                        if (player.partyId == null) return;
                        PartyRecord party = room.parties.get(player.partyId);
                        if (party == null || !playerId.equals(party.leaderPlayerId)) return;
                        party.activeObjective = null;
                        broadcastAllPartyStates();
                        break;
                    }
                    case "COOP_OBJECTIVE_PROGRESS": {
                        if (player.partyId == null) return;
                        PartyRecord party = room.parties.get(player.partyId);
                        if (party == null || party.activeObjective == null || !"active".equals(party.activeObjective.optString("status"))) return;
                        int inc = Math.max(1, payload.optInt("amount", 1));
                        int targetCount = Math.max(1, party.activeObjective.optInt("targetCount", 1));
                        int nextCount = Math.min(targetCount, party.activeObjective.optInt("currentCount", 0) + inc);
                        party.activeObjective.put("currentCount", nextCount);
                        boolean completed = nextCount >= targetCount;
                        if (completed) {
                            party.activeObjective.put("status", "completed");
                            party.activeObjective.put("completedAt", System.currentTimeMillis());
                        }
                        String evType = completed ? "PARTY_OBJECTIVE_COMPLETED" : "PARTY_OBJECTIVE_UPDATED";
                        for (String memberId : party.memberIds) {
                            sendTo(memberId, evType, party.activeObjective);
                        }
                        broadcastAllPartyStates();
                        break;
                    }
                    case "LEAVE_ROOM":
                    case "DISCONNECT":
                        removePlayer(playerId, "left");
                        break;
                    case "KICK_PLAYER": {
                        if (!playerId.equals(room.hostId)) return;
                        String targetId = payload.optString("targetPlayerId", "");
                        if (!targetId.isEmpty() && !targetId.equals(room.hostId) && room.players.containsKey(targetId)) {
                            JSONObject kickPayload = new JSONObject();
                            kickPayload.put("targetPlayerId", targetId);
                            kickPayload.put("reason", "Removed by LAN host.");
                            sendTo(targetId, "PLAYER_KICKED", kickPayload);
                            removePlayer(targetId, "kicked");
                        }
                        break;
                    }
                    case "CLOSE_ROOM":
                        if (playerId.equals(room.hostId)) removePlayer(playerId, "closed");
                        break;
                    default:
                        break;
                }
            }
        } catch (Exception ignored) {
        }
    }

    private JSONObject buildGameStartPayload(JSONObject snap) throws Exception {
        JSONObject start = new JSONObject();
        start.put("roomId", room.roomId);
        start.put("roomCode", room.roomCode);
        start.put("roomName", room.roomName);
        start.put("seed", room.seed);
        start.put("worldName", room.worldName);
        start.put("worldType", room.worldType);
        start.put("difficulty", room.difficulty);
        start.put("hostId", room.hostId);
        start.put("worldSettingsPermission", room.worldSettingsPermission);
        start.put("worldSettings", snap.optJSONObject("gameState") != null ? snap.optJSONObject("gameState").optJSONObject("worldSettings") : new JSONObject());
        start.put("worldTime", snap.optJSONObject("worldTime"));
        start.put("worldWeather", snap.optJSONObject("worldWeather"));
        start.put("requireAllReady", false);
        start.put("room", snap);
        return start;
    }

    private JSONObject buildRoomSnapshot() throws Exception {
        long now = System.currentTimeMillis();
        JSONObject snap = new JSONObject();
        snap.put("roomId", room.roomId);
        snap.put("roomCode", room.roomCode);
        snap.put("roomName", room.roomName);
        snap.put("gameVersion", room.gameVersion);
        snap.put("hostId", room.hostId);
        snap.put("hostName", room.hostName);
        snap.put("maxPlayers", MAX_LAN_PLAYERS);
        snap.put("status", room.status);
        snap.put("createdAt", room.createdAt);
        snap.put("lastActivityAt", now);
        snap.put("serverTimestamp", now);
        snap.put("worldTime", materializeWorldTime(now));
        snap.put("worldWeather", new JSONObject(room.worldWeather.toString()));

        JSONArray playersArr = new JSONArray();
        for (PlayerRecord p : room.players.values()) {
            JSONObject po = new JSONObject();
            po.put("playerId", p.playerId);
            po.put("networkEntityId", p.networkEntityId);
            po.put("displayName", p.displayName);
            po.put("isHost", p.playerId.equals(room.hostId));
            po.put("isReady", p.isReady);
            po.put("joinedAt", p.joinedAt);
            po.put("avatarColor", p.avatarColor);
            po.put("characterId", sanitizeCharacterId(p.characterId, DEFAULT_CHARACTER_ID));
            po.put("pingMs", 3);
            po.put("connectionQuality", "excellent");
            po.put("level", p.level);
            po.put("partyId", p.partyId != null ? p.partyId : JSONObject.NULL);
            po.put("health", p.health);
            po.put("maxHealth", p.maxHealth);
            po.put("isDead", p.isDead);
            po.put("state", p.state);
            playersArr.put(po);
        }
        snap.put("players", playersArr);

        JSONObject worldSettings = new JSONObject();
        worldSettings.put("worldType", room.worldType);
        worldSettings.put("difficulty", room.difficulty);
        worldSettings.put("pvpEnabled", false);
        worldSettings.put("friendlyFire", room.friendlyFire);
        worldSettings.put("staminaUnlimited", "creative".equals(room.worldType));
        worldSettings.put("spawnX", 0);
        worldSettings.put("spawnY", 0);
        worldSettings.put("spawnZ", 4);

        JSONObject gameState = new JSONObject();
        gameState.put("worldName", room.worldName);
        gameState.put("worldType", room.worldType);
        gameState.put("difficulty", room.difficulty);
        gameState.put("seed", room.seed);
        gameState.put("privacy", "public");
        gameState.put("isPrivate", false);
        gameState.put("allowFriends", true);
        gameState.put("requireAllReady", false);
        gameState.put("worldSettingsPermission", room.worldSettingsPermission);
        gameState.put("worldSettings", worldSettings);
        gameState.put("locked", false);
        gameState.put("hasPassword", false);
        snap.put("gameState", gameState);
        return snap;
    }

    private JSONObject defaultPlayerState(double xOffset, String networkEntityId, long now) throws Exception {
        JSONObject st = new JSONObject();
        st.put("x", xOffset);
        st.put("y", 0);
        st.put("z", 4);
        st.put("yaw", 0);
        st.put("vx", 0);
        st.put("vy", 0);
        st.put("vz", 0);
        st.put("movementState", "idle");
        st.put("crouching", false);
        st.put("grounded", true);
        st.put("networkEntityId", networkEntityId);
        st.put("health", 100);
        st.put("maxHealth", 100);
        st.put("isDead", false);
        st.put("serverTime", now);
        return st;
    }

    private void broadcast(String type, String senderId, JSONObject payload, String excludePlayerId) {
        try {
            JSONObject env = new JSONObject();
            env.put("type", type);
            env.put("roomId", room != null ? room.roomId : "");
            env.put("playerId", senderId);
            env.put("seq", seqCounter.incrementAndGet());
            env.put("timestamp", System.currentTimeMillis());
            env.put("payload", payload);
            String json = env.toString();
            for (Map.Entry<String, PlayerSession> entry : sessions.entrySet()) {
                if (excludePlayerId != null && excludePlayerId.equals(entry.getKey())) continue;
                entry.getValue().sendText(json);
            }
        } catch (Exception ignored) {
        }
    }

    private void sendTo(String playerId, String type, JSONObject payload) {
        PlayerSession sess = sessions.get(playerId);
        if (sess == null) return;
        try {
            JSONObject env = new JSONObject();
            env.put("type", type);
            env.put("roomId", room != null ? room.roomId : "");
            env.put("playerId", "server");
            env.put("seq", seqCounter.incrementAndGet());
            env.put("timestamp", System.currentTimeMillis());
            env.put("payload", payload);
            sess.sendText(env.toString());
        } catch (Exception ignored) {
        }
    }

    private static void writeWsFrame(OutputStream out, int opcode, byte[] payload) throws IOException {
        int len = payload.length;
        out.write(0x80 | (opcode & 0x0F));
        if (len < 126) {
            out.write(len);
        } else if (len < 65536) {
            out.write(126);
            out.write((len >> 8) & 0xFF);
            out.write(len & 0xFF);
        } else {
            out.write(127);
            for (int i = 7; i >= 0; i--) {
                out.write((int) (((long) len >> (i * 8)) & 0xFF));
            }
        }
        out.write(payload);
        out.flush();
    }

    private static void sendHttp(OutputStream out, int status, String jsonBody) throws IOException {
        byte[] body = jsonBody.getBytes(StandardCharsets.UTF_8);
        String reason = status == 200 ? "OK" : status == 204 ? "No Content" : status == 409 ? "Conflict" : status == 403 ? "Forbidden" : "Not Found";
        String header =
                "HTTP/1.1 " + status + " " + reason + "\r\n" +
                "Content-Type: application/json; charset=utf-8\r\n" +
                "Content-Length: " + body.length + "\r\n" +
                "Access-Control-Allow-Origin: *\r\n" +
                "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n" +
                "Access-Control-Allow-Headers: Content-Type, Authorization\r\n" +
                "Connection: close\r\n\r\n";
        out.write(header.getBytes(StandardCharsets.UTF_8));
        if (body.length > 0) out.write(body);
        out.flush();
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        int b;
        while ((b = in.read()) != -1) {
            if (b == '\n') break;
            if (b != '\r') baos.write(b);
            if (baos.size() > 8192) break;
        }
        if (b == -1 && baos.size() == 0) return null;
        return baos.toString("UTF-8");
    }

    private static boolean readFully(InputStream in, byte[] dst) throws IOException {
        int off = 0;
        while (off < dst.length) {
            int n = in.read(dst, off, dst.length - off);
            if (n < 0) return false;
            off += n;
        }
        return true;
    }

    private static Map<String, String> parseQuery(String q) {
        Map<String, String> map = new HashMap<>();
        if (q == null || q.isEmpty()) return map;
        for (String pair : q.split("&")) {
            int eq = pair.indexOf('=');
            if (eq > 0) {
                try {
                    String k = URLDecoder.decode(pair.substring(0, eq), "UTF-8");
                    String v = URLDecoder.decode(pair.substring(eq + 1), "UTF-8");
                    map.put(k, v);
                } catch (Exception ignored) {
                }
            }
        }
        return map;
    }
}
