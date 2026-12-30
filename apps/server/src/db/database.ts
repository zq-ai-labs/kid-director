import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  ANONYMOUS_NICKNAMES,
  HOME_ALLOWED_TOOLS,
  HONOR_BADGES,
  PEER_QUESTION_META,
  PEER_REACTION_META,
  getCourseTemplate,
  type AdminSystemSummary,
  type AgeBand,
  type AiProviderName,
  type AuditStatus,
  type ClassSession,
  type ClassroomMode,
  type ComicPanel,
  type ConstraintCheckState,
  type Creation,
  type CreationVersion,
  type CreationVersionOrigin,
  type FeynmanBoardState,
  type GrowthArchiveItem,
  type GrowthArchiveView,
  type GrowthProfile,
  type HomeCompanionMode,
  type HomeGuardrailSettings,
  type HomeSessionSummary,
  type MakerBadgeId,
  type MakerBadgeRecord,
  type ParentTrustSummary,
  type PeerFeedbackItem,
  type PeerQuestionCode,
  type PeerReactionCode,
  type ProductSource,
  type Reflection,
  type ReviewVerdict,
  type RtOperationRecord,
  type RtTimelineEntry,
  type SafeReviewMode,
  type ScreenMode,
  type SeatDetail,
  type SeatStatus,
  type SessionExportReport,
  type SessionOverview,
  type SessionStatus,
  type StudentRole,
  type StudentSeat,
  type TeacherMetrics,
  type TemplateCode,
  type TurnSlot,
} from '@kid-director/shared';
import { hashParentPin, verifyParentPinHash } from '../home/parent-auth.js';

type Row = Record<string, unknown>;

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
}

export class KidDirectorDatabase {
  readonly db: DatabaseSync;

  constructor(private readonly dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  close(): void {
    this.db.close();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS growth_profiles (
        id TEXT PRIMARY KEY,
        anon_code TEXT UNIQUE NOT NULL,
        nickname TEXT NOT NULL,
        interest_memory_json TEXT NOT NULL DEFAULT '[]',
        parent_pin_hash TEXT,
        daily_limit_minutes INTEGER NOT NULL DEFAULT 30,
        daily_cost_cap_cents INTEGER NOT NULL DEFAULT 500,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS class_sessions (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        join_code TEXT UNIQUE NOT NULL,
        template_code TEXT NOT NULL,
        status TEXT NOT NULL,
        safe_mode TEXT NOT NULL,
        max_quota_per_seat INTEGER NOT NULL,
        screen_mode TEXT NOT NULL DEFAULT 'triptych',
        active_showcase_seat_id TEXT,
        show_bug_pins INTEGER NOT NULL DEFAULT 1,
        api_cost_cents INTEGER NOT NULL DEFAULT 0,
        safety_block_count INTEGER NOT NULL DEFAULT 0,
        asr_correction_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        expire_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS student_seats (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        group_no INTEGER NOT NULL,
        growth_profile_id TEXT NOT NULL,
        nickname TEXT NOT NULL,
        partner_nickname TEXT NOT NULL,
        current_role TEXT NOT NULL,
        step INTEGER NOT NULL DEFAULT 1,
        quota_used INTEGER NOT NULL DEFAULT 0,
        extra_quota INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        work_title TEXT NOT NULL DEFAULT '',
        status_note TEXT NOT NULL DEFAULT '',
        helper_request_text TEXT,
        helper_pushed_text TEXT,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES class_sessions(id) ON DELETE CASCADE,
        FOREIGN KEY (growth_profile_id) REFERENCES growth_profiles(id)
      );

      CREATE TABLE IF NOT EXISTS creations (
        id TEXT PRIMARY KEY,
        seat_id TEXT,
        growth_profile_id TEXT NOT NULL,
        source_product TEXT NOT NULL,
        template_code TEXT NOT NULL,
        title TEXT NOT NULL,
        sketch_url TEXT,
        is_final INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (growth_profile_id) REFERENCES growth_profiles(id)
      );

      CREATE TABLE IF NOT EXISTS creation_versions (
        id TEXT PRIMARY KEY,
        creation_id TEXT NOT NULL,
        version_no INTEGER NOT NULL,
        raw_asr_text TEXT,
        confirmed_text TEXT NOT NULL,
        critique_reason TEXT,
        output_url TEXT,
        html_code TEXT,
        audit_status TEXT NOT NULL DEFAULT 'approved',
        audit_note TEXT,
        provider TEXT NOT NULL DEFAULT 'mock',
        created_at TEXT NOT NULL,
        FOREIGN KEY (creation_id) REFERENCES creations(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS reflections (
        creation_id TEXT PRIMARY KEY,
        idea_text TEXT NOT NULL DEFAULT '',
        ai_help_text TEXT NOT NULL DEFAULT '',
        my_change_text TEXT NOT NULL DEFAULT '',
        voice_audio_url TEXT,
        voice_duration_sec INTEGER NOT NULL DEFAULT 0,
        stickers_count INTEGER NOT NULL DEFAULT 0,
        teacher_badge TEXT NOT NULL DEFAULT '',
        teacher_comment TEXT NOT NULL DEFAULT '',
        submitted_to_showcase INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (creation_id) REFERENCES creations(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS home_live_sessions (
        id TEXT PRIMARY KEY,
        growth_profile_id TEXT NOT NULL,
        mode TEXT NOT NULL DEFAULT 'create',
        duration_sec INTEGER NOT NULL DEFAULT 0,
        daily_cost_cents INTEGER NOT NULL DEFAULT 0,
        summary_notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        ended_at TEXT,
        FOREIGN KEY (growth_profile_id) REFERENCES growth_profiles(id)
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        seat_id TEXT,
        layer TEXT NOT NULL,
        action TEXT NOT NULL,
        detail TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS rt_voice_operations (
        operation_id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        profile_id TEXT NOT NULL,
        principal_epoch INTEGER NOT NULL DEFAULT 1,
        scope TEXT NOT NULL,
        generation INTEGER NOT NULL DEFAULT 1,
        capability_id TEXT NOT NULL,
        args_hash TEXT NOT NULL,
        status TEXT NOT NULL,
        result_json TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS rt_voice_timeline (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        profile_id TEXT NOT NULL,
        principal_epoch INTEGER NOT NULL DEFAULT 1,
        privacy_rev INTEGER NOT NULL DEFAULT 1,
        scope TEXT NOT NULL,
        entry_type TEXT NOT NULL,
        summary TEXT NOT NULL,
        source_entity_ids TEXT NOT NULL DEFAULT '[]',
        snapshot_ref TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS peer_feedbacks (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        target_creation_id TEXT NOT NULL,
        target_seat_id TEXT NOT NULL,
        from_seat_id TEXT NOT NULL,
        from_nickname TEXT NOT NULL,
        reaction_code TEXT NOT NULL,
        question_code TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES class_sessions(id) ON DELETE CASCADE,
        FOREIGN KEY (target_creation_id) REFERENCES creations(id) ON DELETE CASCADE
      );
    `);

    // 幂等列迁移：无损兼容已有本地/线上数据库
    this.ensureColumn('growth_profiles', 'parent_pin_hash', 'TEXT');
    this.ensureColumn('growth_profiles', 'daily_limit_minutes', 'INTEGER NOT NULL DEFAULT 30');
    this.ensureColumn('growth_profiles', 'daily_cost_cap_cents', 'INTEGER NOT NULL DEFAULT 500');
    this.ensureColumn('growth_profiles', 'age_band', "TEXT NOT NULL DEFAULT 'senior'");
    this.ensureColumn('growth_profiles', 'badges_json', "TEXT NOT NULL DEFAULT '[]'");
    this.ensureColumn('home_live_sessions', 'mode', "TEXT NOT NULL DEFAULT 'create'");
    this.ensureColumn('home_live_sessions', 'ended_at', 'TEXT');
    this.ensureColumn('home_live_sessions', 'board_state_json', 'TEXT');
    this.ensureColumn('audit_logs', 'profile_id', 'TEXT');
    this.ensureColumn('creation_versions', 'comic_panels_json', 'TEXT');
    this.ensureColumn('creation_versions', 'origin', "TEXT NOT NULL DEFAULT 'student'");
    this.ensureColumn('class_sessions', 'classroom_mode', "TEXT NOT NULL DEFAULT 'guided'");
    this.ensureColumn('class_sessions', 'active_turn', "TEXT NOT NULL DEFAULT 'A'");
    this.ensureColumn('class_sessions', 'peer_gallery_open', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('student_seats', 'station_no', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('student_seats', 'turn_slot', "TEXT NOT NULL DEFAULT 'A'");
    this.ensureColumn('creations', 'constraints_state_json', "TEXT NOT NULL DEFAULT '{}'");
    this.ensureColumn('creations', 'review_verdict', 'TEXT');

    // 回填历史席位的物理工位号
    this.db.exec(`UPDATE student_seats SET station_no = group_no WHERE station_no = 0`);

    // 高频课中并发查询索引（幂等创建，显著加速多平板实时同步与管理台统计）
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_student_seats_session_group ON student_seats(session_id, group_no);
      CREATE INDEX IF NOT EXISTS idx_student_seats_session_station ON student_seats(session_id, station_no, turn_slot);
      CREATE INDEX IF NOT EXISTS idx_creations_seat_id ON creations(seat_id);
      CREATE INDEX IF NOT EXISTS idx_creations_profile_updated ON creations(growth_profile_id, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_creation_versions_creation_ver ON creation_versions(creation_id, version_no);
      CREATE INDEX IF NOT EXISTS idx_home_sessions_profile_created ON home_live_sessions(growth_profile_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_profile_created ON audit_logs(profile_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_rt_voice_ops_session ON rt_voice_operations(session_id, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_rt_voice_timeline_part ON rt_voice_timeline(profile_id, session_id, principal_epoch, created_at DESC);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_peer_feedback_unique ON peer_feedbacks(target_creation_id, from_seat_id);
      CREATE INDEX IF NOT EXISTS idx_peer_feedback_session ON peer_feedbacks(session_id, target_seat_id, created_at DESC);
    `);
  }

  private generateUniqueAnonCode(): string {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const num = 100 + crypto.randomInt(0, 900);
      const code = `SZ-${num}`;
      const hit = this.db.prepare('SELECT 1 FROM growth_profiles WHERE anon_code = ?').get(code);
      if (!hit) return code;
    }
    return `SZ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  }

  private ensureColumn(table: string, column: string, definition: string): void {
    const cols = this.db.prepare(`PRAGMA table_info(${table})`).all() as Row[];
    if (!cols.some((c) => String(c.name) === column)) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }

  /**
   * T+7 自动清理已过期临时课堂及关联本地上传媒体（保护 sess_demo 与 /demo/* 静态素材）
   */
  cleanupExpiredSessions(onDeleteUploadUrl?: (url: string) => void): number {
    const now = new Date().toISOString();
    const expired = this.db
      .prepare(`SELECT id FROM class_sessions WHERE expire_at < ? AND id != 'sess_demo'`)
      .all(now) as Row[];

    if (expired.length === 0) return 0;

    const del = this.db.prepare('DELETE FROM class_sessions WHERE id = ?');
    for (const row of expired) {
      const sessionId = String(row.id);
      if (onDeleteUploadUrl) {
        const mediaRows = this.db
          .prepare(
            `SELECT c.sketch_url, r.voice_audio_url
             FROM creations c
             JOIN student_seats s ON s.id = c.seat_id
             LEFT JOIN reflections r ON r.creation_id = c.id
             WHERE s.session_id = ?`
          )
          .all(sessionId) as Row[];
        const verRows = this.db
          .prepare(
            `SELECT v.output_url
             FROM creation_versions v
             JOIN creations c ON c.id = v.creation_id
             JOIN student_seats s ON s.id = c.seat_id
             WHERE s.session_id = ?`
          )
          .all(sessionId) as Row[];

        const urls = new Set<string>();
        for (const m of mediaRows) {
          if (m.sketch_url && String(m.sketch_url).startsWith('/uploads/')) urls.add(String(m.sketch_url));
          if (m.voice_audio_url && String(m.voice_audio_url).startsWith('/uploads/')) urls.add(String(m.voice_audio_url));
        }
        for (const v of verRows) {
          if (v.output_url && String(v.output_url).startsWith('/uploads/')) urls.add(String(v.output_url));
        }
        for (const url of urls) {
          onDeleteUploadUrl(url);
        }
      }
      del.run(sessionId);
    }
    return expired.length;
  }

  /**
   * 首次冷启动自动写入深圳周末公益试点完整演示场（教室码 8429，4 组真实联调数据）
   */
  ensureDemoSeed(retentionDays = 7): void {
    const existing = this.db.prepare(`SELECT id FROM class_sessions WHERE id = 'sess_demo'`).get() as Row | undefined;
    if (existing) {
      // 对已有旧库升级幂等补齐 Club v1 演示字段与同伴好奇提问种子
      this.db
        .prepare(
          `UPDATE class_sessions
           SET classroom_mode = CASE WHEN classroom_mode = 'guided' THEN 'rehearsal' ELSE classroom_mode END,
               peer_gallery_open = 1
           WHERE id = 'sess_demo'`
        )
        .run();
      // 幂等修复旧库中 01 组与 04 组演示素材跨主题穿帮（鲸鱼校车/红树林各自独立草图与初稿）
      this.db
        .prepare(
          `UPDATE creations
           SET sketch_url = '/demo/bus-sketch.svg'
           WHERE id = 'cr_demo_01' AND (sketch_url IS NULL OR sketch_url = '/demo/sketch.jpg')`
        )
        .run();
      this.db
        .prepare(
          `UPDATE creation_versions
           SET output_url = '/demo/bus-v1.svg'
           WHERE id = 'ver_d1_1' AND output_url = '/demo/v1.jpg'`
        )
        .run();
      this.db
        .prepare(
          `UPDATE creations
           SET sketch_url = '/demo/mangrove-sketch.svg'
           WHERE id = 'cr_demo_04' AND (sketch_url IS NULL OR sketch_url = '/demo/sketch.jpg')`
        )
        .run();
      this.db
        .prepare(
          `UPDATE student_seats
           SET work_title = '超级机械臂醒狮茶机器人'
           WHERE id = 'seat_demo_03' AND work_title LIKE '%严审拦截例%'`
        )
        .run();
      this.db
        .prepare(
          `UPDATE creations
           SET title = '超级机械臂醒狮茶机器人'
           WHERE id = 'cr_demo_03' AND title LIKE '%严审拦截例%'`
        )
        .run();
      this.ensureDemoPeerFeedbacks();
      return;
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const expireIso = new Date(now.getTime() + retentionDays * 86_400_000).toISOString();

    const profiles: Array<{ id: string; anonCode: string; nickname: string; memories: string[] }> = [
      {
        id: 'prof_sz027',
        anonCode: 'SZ-027',
        nickname: '乐高侠',
        memories: ['喜欢未来交通工具与海洋动物', '擅长把复杂结构拆成三步讲清楚'],
      },
      {
        id: 'prof_sz028',
        anonCode: 'SZ-028',
        nickname: '闪电猫',
        memories: [
          '喜欢醒狮、功夫茶与深圳湾夜景',
          '做小游戏偏好“先给线索不直接报答案”',
          '偏好用画线段图理解应用题',
        ],
      },
      {
        id: 'prof_sz029',
        anonCode: 'SZ-029',
        nickname: '暴龙宝',
        memories: ['喜欢恐龙和炫酷机械装置'],
      },
      {
        id: 'prof_sz030',
        anonCode: 'SZ-030',
        nickname: '小海豚',
        memories: ['关心红树林与白鹭生态保护'],
      },
    ];

    const insProf = this.db.prepare(
      `INSERT OR IGNORE INTO growth_profiles (id, anon_code, nickname, interest_memory_json, parent_pin_hash, daily_limit_minutes, daily_cost_cap_cents, created_at) VALUES (?, ?, ?, ?, ?, 30, 500, ?)`
    );
    const defaultPinHash = hashParentPin('1234');
    for (const p of profiles) {
      insProf.run(p.id, p.anonCode, p.nickname, JSON.stringify(p.memories), defaultPinHash, nowIso);
    }

    this.db
      .prepare(
        `INSERT INTO class_sessions (
          id, title, join_code, template_code, status, safe_mode, max_quota_per_seat,
          screen_mode, active_showcase_seat_id, show_bug_pins, api_cost_cents,
          safety_block_count, asr_correction_count, created_at, expire_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'sess_demo',
        '深圳周末公益试点 · 首期小导演体验场',
        '8429',
        'S',
        'active',
        'standard',
        6,
        'triptych',
        'seat_demo_02',
        1,
        380,
        1,
        9,
        nowIso,
        expireIso
      );

    // 4 组完整席位
    const seats = [
      {
        id: 'seat_demo_01',
        groupNo: 1,
        profileId: 'prof_sz027',
        nickname: '乐高侠',
        partner: '星星',
        role: 'director',
        step: 4,
        quotaUsed: 3,
        status: 'done',
        workTitle: '深圳湾鲸鱼水陆空校车',
        statusNote: '已完成三问复盘与 14 秒童声录音',
        helperReq: null,
      },
      {
        id: 'seat_demo_02',
        groupNo: 2,
        profileId: 'prof_sz028',
        nickname: '闪电猫',
        partner: '火箭熊',
        role: 'director',
        step: 3,
        quotaUsed: 2,
        status: 'active',
        workTitle: '送给爷爷的深圳湾醒狮功夫茶机器人',
        statusNote: '成功抓出 V1 三处破绽并完成二次迭代',
        helperReq: null,
      },
      {
        id: 'seat_demo_03',
        groupNo: 3,
        profileId: 'prof_sz029',
        nickname: '暴龙宝',
        partner: '橘子',
        role: 'director',
        step: 3,
        quotaUsed: 1,
        status: 'review',
        workTitle: '超级机械臂醒狮茶机器人',
        statusNote: '自动质检提示：画面出现多肢体异常（3只手），等待教师人工复核',
        helperReq: null,
      },
      {
        id: 'seat_demo_04',
        groupNo: 4,
        profileId: 'prof_sz030',
        nickname: '小海豚',
        partner: '糯米',
        role: 'director',
        step: 2,
        quotaUsed: 1,
        status: 'help',
        workTitle: '保护深圳湾红树林与白鹭',
        statusNote: '语音将“白鹭”识别为“白鹿”，请求助教远程修正推送',
        helperReq: '深圳湾金色夕阳下的红树林与洁白优雅的白鹭起飞，留出干净天空写标题：别让候鸟的家变成塑料仓库',
      },
    ];

    const insSeat = this.db.prepare(
      `INSERT INTO student_seats (
        id, session_id, group_no, growth_profile_id, nickname, partner_nickname,
        current_role, step, quota_used, extra_quota, status, work_title,
        status_note, helper_request_text, helper_pushed_text, updated_at
      ) VALUES (?, 'sess_demo', ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, NULL, ?)`
    );
    for (const s of seats) {
      insSeat.run(
        s.id,
        s.groupNo,
        s.profileId,
        s.nickname,
        s.partner,
        s.role,
        s.step,
        s.quotaUsed,
        s.status,
        s.workTitle,
        s.statusNote,
        s.helperReq,
        nowIso
      );
    }

    const insCreation = this.db.prepare(
      `INSERT INTO creations (id, seat_id, growth_profile_id, source_product, template_code, title, sketch_url, is_final, created_at, updated_at)
       VALUES (?, ?, ?, 'class', ?, ?, ?, ?, ?, ?)`
    );
    const insVer = this.db.prepare(
      `INSERT INTO creation_versions (id, creation_id, version_no, raw_asr_text, confirmed_text, critique_reason, output_url, html_code, audit_status, audit_note, provider, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 'mock', ?)`
    );
    const insRef = this.db.prepare(
      `INSERT INTO reflections (creation_id, idea_text, ai_help_text, my_change_text, voice_audio_url, voice_duration_sec, stickers_count, teacher_badge, teacher_comment, submitted_to_showcase, updated_at)
       VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`
    );

    // 01 组：已定稿（主题 A 鲸鱼校车独立手绘草图与 V1 阴天方正初稿，彻底零穿帮）
    insCreation.run('cr_demo_01', 'seat_demo_01', 'prof_sz027', 'A', '深圳湾鲸鱼水陆空校车', '/demo/bus-sketch.svg', 1, nowIso, nowIso);
    insVer.run('ver_d1_1', 'cr_demo_01', 1, '画一台鲸鱼校车', '深圳湾透明鲸鱼水陆空三栖校车', null, '/demo/bus-v1.svg', 'approved', null, nowIso);
    insVer.run('ver_d1_2', 'cr_demo_01', 2, null, '深圳湾透明鲸鱼水陆空三栖校车', '把灰暗天空换成晴朗深圳湾海面，并加上透明太阳能机翼', '/demo/bus.jpg', 'approved', null, nowIso);
    insRef.run(
      'cr_demo_01',
      '我想设计一辆每天都能看海的鲸鱼水陆空校车，上学路上不堵车。',
      'AI 帮我做出了透明玻璃顶和阳光下的浪花反光效果。',
      '第一版没有翅膀，我指挥 AI 加上太阳能羽翼并把车身改圆润。',
      14,
      15,
      '脑洞突破想象奖',
      '空间构思极具童趣，能清晰描述交通工具的安全规则与能源来源。',
      1,
      nowIso
    );

    // 02 组：闪电猫 & 火箭熊（核心主力组，对应 SZ-028）
    insCreation.run('cr_demo_02', 'seat_demo_02', 'prof_sz028', 'S', '送给爷爷的深圳湾醒狮功夫茶机器人', '/demo/sketch.jpg', 1, nowIso, nowIso);
    insVer.run(
      'ver_d2_1',
      'cr_demo_02',
      1,
      '给爱喝茶的爷爷做一个大红星师泡茶机器人，在马莲春节看烟花',
      '给爱喝功夫茶的爷爷设计一台未来自动控温醒狮泡茶机器人，圆滚滚大红绒毛造型，两只对称小手端着紫砂壶和白瓷茶杯，背景是深圳湾跨海大桥的新春烟花夜景，温暖皮克斯绘本光影。',
      null,
      '/demo/v1.jpg',
      'approved',
      null,
      nowIso
    );
    insVer.run(
      'ver_d2_2',
      'cr_demo_02',
      2,
      null,
      '给爱喝功夫茶的爷爷设计一台未来自动控温醒狮泡茶机器人，圆滚滚大红绒毛造型，两只对称小手端着紫砂壶和白瓷茶杯，背景是深圳湾跨海大桥的新春烟花夜景，温暖皮克斯绘本光影。',
      '保留红醒狮主体，去掉多画的第 3 只机械手，把灰暗实验室换成深圳湾烟花夜景和原木茶桌，胸口乱码改成清晰暖光马年图标。',
      '/demo/v2.jpg',
      'approved',
      null,
      nowIso
    );
    insRef.run(
      'cr_demo_02',
      '我想给爱喝茶的爷爷设计一台红色醒狮功夫茶机器人，在深圳过年时陪他自动控温泡茶。',
      'AI 把我的想法和草图变成了很有电影感的 3D 画面，还做出了茶杯里冒热气的细节。',
      '第一版 AI 画在了冷冰冰的灰暗实验室里，还多画了一只机械手、胸口文字糊成乱码。我指挥它改回温暖的原木茶桌、加上深圳湾烟花，并去掉多余的手臂。',
      13,
      18,
      HONOR_BADGES[0],
      '孩子在面对 AI 初稿时没有盲目接受，而是主动对照手绘草图，精准指出了背景氛围、手臂数量与胸口乱码三处漏洞，并用清晰的自然语言完成二次迭代，展现出很强的批判性判断与人类主导意识。',
      1,
      nowIso
    );

    // 03 组：严审待人工决策例
    insCreation.run('cr_demo_03', 'seat_demo_03', 'prof_sz029', 'S', '超级机械臂醒狮茶机器人', '/demo/sketch.jpg', 0, nowIso, nowIso);
    insVer.run(
      'ver_d3_1',
      'cr_demo_03',
      1,
      '红色醒狮机器人端茶杯',
      '圆滚滚红色醒狮功夫茶机器人',
      null,
      '/demo/v1.jpg',
      'pending',
      '自动质检提示：画面出现多肢体异常（3只手），等待教师放行或安全重绘',
      nowIso
    );

    // 04 组：请求助教代打字例（主题 D 红树林专属手绘草图）
    insCreation.run('cr_demo_04', 'seat_demo_04', 'prof_sz030', 'D', '保护深圳湾红树林与白鹭', '/demo/mangrove-sketch.svg', 0, nowIso, nowIso);
    insVer.run(
      'ver_d4_1',
      'cr_demo_04',
      1,
      '深圳湾红树林和白鹿飞起来',
      '深圳湾红树林与洁白优雅的白鹭起飞公益海报',
      null,
      '/demo/mangrove.jpg',
      'approved',
      null,
      nowIso
    );

    // 演示场默认启用 rehearsal 快捷体验模式与同伴画廊，并写入 2 条同班白名单好奇提问
    this.db
      .prepare(`UPDATE class_sessions SET classroom_mode = 'rehearsal', peer_gallery_open = 1 WHERE id = 'sess_demo'`)
      .run();
    this.db
      .prepare(`UPDATE student_seats SET station_no = group_no, turn_slot = 'A' WHERE session_id = 'sess_demo'`)
      .run();
    this.db
      .prepare(
        `UPDATE creations
         SET constraints_state_json = ?, review_verdict = 'met'
         WHERE id = 'cr_demo_02'`
      )
      .run(JSON.stringify({ s_user: 'passed', s_symmetry: 'passed', s_scene: 'passed' }));
    this.ensureDemoPeerFeedbacks();
  }

  private ensureDemoPeerFeedbacks(): void {
    const cnt = this.db
      .prepare(`SELECT COUNT(*) AS cnt FROM peer_feedbacks WHERE session_id = 'sess_demo'`)
      .get() as Row;
    if (Number(cnt?.cnt ?? 0) > 0) return;

    const nowIso = new Date().toISOString();
    const hasDemoCr = this.db.prepare(`SELECT 1 FROM creations WHERE id = 'cr_demo_02'`).get();
    if (!hasDemoCr) return;

    const insFb = this.db.prepare(
      `INSERT OR IGNORE INTO peer_feedbacks (
        id, session_id, target_creation_id, target_seat_id, from_seat_id, from_nickname,
        reaction_code, question_code, created_at
      ) VALUES (?, 'sess_demo', ?, ?, ?, ?, ?, ?, ?)`
    );
    insFb.run('pfb_demo_1', 'cr_demo_02', 'seat_demo_02', 'seat_demo_01', '乐高侠', 'sharp_inspector', 'q_hardest_bug', nowIso);
    insFb.run('pfb_demo_2', 'cr_demo_02', 'seat_demo_02', 'seat_demo_04', '小海豚', 'warm_story', 'q_how_idea', nowIso);
    const hasDemoCr1 = this.db.prepare(`SELECT 1 FROM creations WHERE id = 'cr_demo_01'`).get();
    if (hasDemoCr1) {
      insFb.run('pfb_demo_3', 'cr_demo_01', 'seat_demo_01', 'seat_demo_02', '闪电猫', 'creative_wow', 'q_co_world', nowIso);
    }
  }

  private mapPeerFeedback(row: Row): PeerFeedbackItem {
    const reactionCode = String(row.reaction_code) as PeerReactionCode;
    const questionCode = row.question_code ? (String(row.question_code) as PeerQuestionCode) : undefined;
    return {
      id: String(row.id),
      sessionId: String(row.session_id),
      targetCreationId: String(row.target_creation_id),
      targetSeatId: String(row.target_seat_id),
      fromSeatId: String(row.from_seat_id),
      fromNickname: String(row.from_nickname),
      reactionCode,
      reactionLabel: PEER_REACTION_META[reactionCode]?.label ?? '真棒的创意',
      questionCode,
      questionText: questionCode ? PEER_QUESTION_META[questionCode] : undefined,
      createdAt: String(row.created_at),
    };
  }

  private listPeerFeedbacksByCreation(creationId: string): PeerFeedbackItem[] {
    const rows = this.db
      .prepare('SELECT * FROM peer_feedbacks WHERE target_creation_id = ? ORDER BY created_at DESC')
      .all(creationId) as Row[];
    return rows.map((r) => this.mapPeerFeedback(r));
  }

  private mapSession(row: Row): ClassSession {
    return {
      id: String(row.id),
      title: String(row.title),
      joinCode: String(row.join_code),
      templateCode: String(row.template_code) as TemplateCode,
      status: String(row.status) as SessionStatus,
      safeMode: String(row.safe_mode) as SafeReviewMode,
      maxQuotaPerSeat: Number(row.max_quota_per_seat),
      classroomMode: (String(row.classroom_mode || 'guided') as ClassroomMode),
      activeTurn: (String(row.active_turn || 'A') as TurnSlot),
      peerGalleryOpen: Boolean(row.peer_gallery_open),
      screenMode: (String(row.screen_mode || 'triptych') as ScreenMode),
      activeShowcaseSeatId: row.active_showcase_seat_id ? String(row.active_showcase_seat_id) : null,
      showBugPins: Boolean(row.show_bug_pins),
      apiCostCents: Number(row.api_cost_cents ?? 0),
      safetyBlockCount: Number(row.safety_block_count ?? 0),
      asrCorrectionCount: Number(row.asr_correction_count ?? 0),
      createdAt: String(row.created_at),
      expireAt: String(row.expire_at),
    };
  }

  private mapSeat(row: Row): StudentSeat {
    const groupNo = Number(row.group_no);
    const stationNo = Number(row.station_no ?? 0) || groupNo;
    return {
      id: String(row.id),
      sessionId: String(row.session_id),
      groupNo,
      stationNo,
      turnSlot: (String(row.turn_slot || 'A') as TurnSlot),
      growthProfileId: String(row.growth_profile_id),
      anonCode: String(row.anon_code ?? ''),
      nickname: String(row.nickname),
      partnerNickname: String(row.partner_nickname),
      currentRole: String(row.current_role) as StudentRole,
      step: Math.min(4, Math.max(1, Number(row.step))) as 1 | 2 | 3 | 4,
      quotaUsed: Number(row.quota_used),
      extraQuota: Number(row.extra_quota ?? 0),
      status: String(row.status) as SeatStatus,
      workTitle: String(row.work_title ?? ''),
      statusNote: String(row.status_note ?? ''),
      helperRequestText: row.helper_request_text ? String(row.helper_request_text) : null,
      helperPushedText: row.helper_pushed_text ? String(row.helper_pushed_text) : null,
      updatedAt: String(row.updated_at),
    };
  }

  private mapCreation(row: Row): Creation {
    const verRows = this.db
      .prepare('SELECT * FROM creation_versions WHERE creation_id = ? ORDER BY version_no ASC')
      .all(String(row.id)) as Row[];

    const versions: CreationVersion[] = verRows.map((v) => ({
      id: String(v.id),
      creationId: String(v.creation_id),
      versionNo: Number(v.version_no),
      rawAsrText: v.raw_asr_text ? String(v.raw_asr_text) : undefined,
      confirmedText: String(v.confirmed_text),
      critiqueReason: v.critique_reason ? String(v.critique_reason) : undefined,
      outputUrl: v.output_url ? String(v.output_url) : undefined,
      htmlCode: v.html_code ? String(v.html_code) : undefined,
      comicPanels: v.comic_panels_json
        ? (JSON.parse(String(v.comic_panels_json)) as ComicPanel[])
        : undefined,
      auditStatus: String(v.audit_status) as AuditStatus,
      auditNote: v.audit_note ? String(v.audit_note) : undefined,
      origin: (String(v.origin || 'student') as CreationVersionOrigin),
      provider: (String(v.provider || 'mock') as AiProviderName),
      createdAt: String(v.created_at),
    }));

    let constraintsState: Record<string, ConstraintCheckState> = {};
    try {
      constraintsState = JSON.parse(String(row.constraints_state_json || '{}')) as Record<
        string,
        ConstraintCheckState
      >;
    } catch {
      constraintsState = {};
    }

    return {
      id: String(row.id),
      seatId: row.seat_id ? String(row.seat_id) : undefined,
      growthProfileId: String(row.growth_profile_id),
      sourceProduct: String(row.source_product) as ProductSource,
      templateCode: String(row.template_code) as TemplateCode,
      title: String(row.title),
      sketchUrl: row.sketch_url ? String(row.sketch_url) : undefined,
      constraintsState,
      reviewVerdict: (row.review_verdict ? String(row.review_verdict) : null) as ReviewVerdict | null,
      versions,
      isFinal: Boolean(row.is_final),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapReflection(row: Row | undefined): Reflection | null {
    if (!row) return null;
    return {
      creationId: String(row.creation_id),
      ideaText: String(row.idea_text ?? ''),
      aiHelpText: String(row.ai_help_text ?? ''),
      myChangeText: String(row.my_change_text ?? ''),
      voiceAudioUrl: row.voice_audio_url ? String(row.voice_audio_url) : undefined,
      voiceDurationSec: Number(row.voice_duration_sec ?? 0),
      stickersCount: Number(row.stickers_count ?? 0),
      teacherBadge: String(row.teacher_badge ?? HONOR_BADGES[0]),
      teacherComment: String(row.teacher_comment ?? ''),
      submittedToShowcase: Boolean(row.submitted_to_showcase),
      updatedAt: String(row.updated_at),
    };
  }

  listSessions(): ClassSession[] {
    const rows = this.db.prepare('SELECT * FROM class_sessions ORDER BY created_at DESC').all() as Row[];
    return rows.map((r) => this.mapSession(r));
  }

  getAdminSummary(): AdminSystemSummary {
    const sAgg = this.db
      .prepare(
        `SELECT
           COUNT(*) AS total_sessions,
           SUM(CASE WHEN status != 'ended' THEN 1 ELSE 0 END) AS active_sessions,
           COALESCE(SUM(safety_block_count), 0) AS total_safety_blocks,
           COALESCE(SUM(asr_correction_count), 0) AS total_asr_corrections,
           COALESCE(SUM(api_cost_cents), 0) AS total_api_cost_cents
         FROM class_sessions`
      )
      .get() as Row;
    const seatRow = this.db.prepare('SELECT COUNT(*) AS cnt FROM student_seats').get() as Row;
    const profileRow = this.db.prepare('SELECT COUNT(*) AS cnt FROM growth_profiles').get() as Row;
    const verRow = this.db.prepare('SELECT COUNT(*) AS cnt FROM creation_versions').get() as Row;
    const auditRows = this.db
      .prepare(
        `SELECT layer, action, detail, created_at
         FROM audit_logs
         ORDER BY created_at DESC
         LIMIT 6`
      )
      .all() as Row[];

    return {
      totalSessions: Number(sAgg?.total_sessions ?? 0),
      activeSessions: Number(sAgg?.active_sessions ?? 0),
      totalSeats: Number(seatRow?.cnt ?? 0),
      totalProfiles: Number(profileRow?.cnt ?? 0),
      totalVersions: Number(verRow?.cnt ?? 0),
      totalSafetyBlocks: Number(sAgg?.total_safety_blocks ?? 0),
      totalAsrCorrections: Number(sAgg?.total_asr_corrections ?? 0),
      totalApiCostCents: Number(sAgg?.total_api_cost_cents ?? 0),
      recentAuditEvents: auditRows.map((r) => ({
        layer: String(r.layer ?? ''),
        action: String(r.action ?? ''),
        detail: String(r.detail ?? ''),
        createdAt: String(r.created_at ?? ''),
      })),
      generatedAt: new Date().toISOString(),
    };
  }

  deleteSession(sessionId: string): { ok: boolean; reason?: string } {
    if (sessionId === 'sess_demo') {
      return { ok: false, reason: '默认演示课堂（8429）受保护不可删除，可使用一键还原功能重置' };
    }
    const existing = this.findSession(sessionId);
    if (!existing) {
      return { ok: false, reason: '课堂不存在' };
    }
    this.db.prepare('DELETE FROM class_sessions WHERE id = ?').run(existing.id);
    this.logAudit({
      layer: 'ADMIN_SESSION_CLEANUP',
      action: 'deleted',
      detail: `管理员归档清理课堂 ${existing.title} (${existing.joinCode})`,
    });
    return { ok: true };
  }

  findSession(idOrCode: string): ClassSession | null {
    const key = idOrCode.trim();
    const row = this.db
      .prepare('SELECT * FROM class_sessions WHERE id = ? OR join_code = ?')
      .get(key, key) as Row | undefined;
    if (!row && key === 'demo') {
      const demoRow = this.db.prepare(`SELECT * FROM class_sessions WHERE id = 'sess_demo'`).get() as Row | undefined;
      return demoRow ? this.mapSession(demoRow) : null;
    }
    return row ? this.mapSession(row) : null;
  }

  createSession(input: {
    title?: string;
    templateCode: TemplateCode;
    safeMode: SafeReviewMode;
    maxQuotaPerSeat: number;
    retentionDays: number;
    classroomMode?: ClassroomMode;
    peerGalleryOpen?: boolean;
  }): ClassSession {
    const now = new Date();
    const expire = new Date(now.getTime() + input.retentionDays * 86_400_000);
    const tpl = getCourseTemplate(input.templateCode);

    let joinCode = String(Math.floor(1000 + Math.random() * 9000));
    while (this.db.prepare('SELECT 1 FROM class_sessions WHERE join_code = ?').get(joinCode)) {
      joinCode = String(Math.floor(1000 + Math.random() * 9000));
    }

    const id = uid('sess');
    const title = input.title?.trim() || `${tpl?.tag ?? input.templateCode} · 互动创作场`;
    const classroomMode: ClassroomMode = input.classroomMode ?? 'guided';
    const peerGalleryOpen = input.peerGalleryOpen ? 1 : 0;

    this.db
      .prepare(
        `INSERT INTO class_sessions (
          id, title, join_code, template_code, status, safe_mode, max_quota_per_seat,
          classroom_mode, active_turn, peer_gallery_open,
          screen_mode, active_showcase_seat_id, show_bug_pins, api_cost_cents,
          safety_block_count, asr_correction_count, created_at, expire_at
        ) VALUES (?, ?, ?, ?, 'active', ?, ?, ?, 'A', ?, 'triptych', NULL, 1, 0, 0, 0, ?, ?)`
      )
      .run(
        id,
        title,
        joinCode,
        input.templateCode,
        input.safeMode,
        input.maxQuotaPerSeat,
        classroomMode,
        peerGalleryOpen,
        now.toISOString(),
        expire.toISOString()
      );

    return this.findSession(id)!;
  }

  updateSession(
    sessionId: string,
    patch: Partial<{
      status: SessionStatus;
      safeMode: SafeReviewMode;
      templateCode: TemplateCode;
      classroomMode: ClassroomMode;
      activeTurn: TurnSlot;
      peerGalleryOpen: boolean;
      screenMode: ScreenMode;
      activeShowcaseSeatId: string | null;
      showBugPins: boolean;
      maxQuotaPerSeat: number;
    }>
  ): ClassSession | null {
    const current = this.findSession(sessionId);
    if (!current) return null;

    const next = {
      status: patch.status ?? current.status,
      safeMode: patch.safeMode ?? current.safeMode,
      templateCode: patch.templateCode ?? current.templateCode,
      classroomMode: patch.classroomMode ?? current.classroomMode,
      activeTurn: patch.activeTurn ?? current.activeTurn,
      peerGalleryOpen:
        patch.peerGalleryOpen !== undefined
          ? patch.peerGalleryOpen
          : patch.status === 'paused'
            ? false
            : current.peerGalleryOpen,
      screenMode: patch.screenMode ?? current.screenMode,
      activeShowcaseSeatId:
        patch.activeShowcaseSeatId !== undefined ? patch.activeShowcaseSeatId : current.activeShowcaseSeatId,
      showBugPins: patch.showBugPins !== undefined ? patch.showBugPins : current.showBugPins,
      maxQuotaPerSeat: patch.maxQuotaPerSeat ?? current.maxQuotaPerSeat,
    };

    this.db
      .prepare(
        `UPDATE class_sessions
         SET status = ?, safe_mode = ?, template_code = ?, classroom_mode = ?,
             active_turn = ?, peer_gallery_open = ?, screen_mode = ?,
             active_showcase_seat_id = ?, show_bug_pins = ?, max_quota_per_seat = ?
         WHERE id = ?`
      )
      .run(
        next.status,
        next.safeMode,
        next.templateCode,
        next.classroomMode,
        next.activeTurn,
        next.peerGalleryOpen ? 1 : 0,
        next.screenMode,
        next.activeShowcaseSeatId,
        next.showBugPins ? 1 : 0,
        next.maxQuotaPerSeat,
        current.id
      );

    return this.findSession(current.id);
  }

  incrementSessionCounters(
    sessionId: string,
    delta: { apiCostCents?: number; safetyBlockCount?: number; asrCorrectionCount?: number }
  ): void {
    this.db
      .prepare(
        `UPDATE class_sessions
         SET api_cost_cents = api_cost_cents + ?,
             safety_block_count = safety_block_count + ?,
             asr_correction_count = asr_correction_count + ?
         WHERE id = ?`
      )
      .run(
        delta.apiCostCents ?? 0,
        delta.safetyBlockCount ?? 0,
        delta.asrCorrectionCount ?? 0,
        sessionId
      );
  }

  swapAllSeatRoles(sessionId: string): SeatDetail[] {
    const now = new Date().toISOString();
    const rows = this.db
      .prepare('SELECT id, nickname, partner_nickname, current_role FROM student_seats WHERE session_id = ?')
      .all(sessionId) as Row[];

    const upd = this.db.prepare(
      `UPDATE student_seats SET nickname = ?, partner_nickname = ?, current_role = ?, updated_at = ? WHERE id = ?`
    );
    for (const r of rows) {
      const nextRole: StudentRole = String(r.current_role) === 'director' ? 'inspector' : 'director';
      upd.run(String(r.partner_nickname), String(r.nickname), nextRole, now, String(r.id));
    }

    return this.getSessionOverview(sessionId)?.seats ?? [];
  }

  getSeatDetail(seatId: string): SeatDetail | null {
    const seatRow = this.db
      .prepare(
        `SELECT s.*, p.anon_code
         FROM student_seats s
         JOIN growth_profiles p ON p.id = s.growth_profile_id
         WHERE s.id = ?`
      )
      .get(seatId) as Row | undefined;
    if (!seatRow) return null;

    const seat = this.mapSeat(seatRow);
    const crRow = this.db
      .prepare('SELECT * FROM creations WHERE seat_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(seat.id) as Row | undefined;

    const creation = crRow ? this.mapCreation(crRow) : null;
    const refRow = creation
      ? (this.db.prepare('SELECT * FROM reflections WHERE creation_id = ?').get(creation.id) as Row | undefined)
      : undefined;
    const peerFeedbacks = creation ? this.listPeerFeedbacksByCreation(creation.id) : [];

    return {
      seat,
      creation,
      reflection: this.mapReflection(refRow),
      peerFeedbacks,
    };
  }

  getSessionOverview(idOrCode: string): SessionOverview | null {
    const session = this.findSession(idOrCode);
    if (!session) return null;

    const template = getCourseTemplate(session.templateCode) ?? getCourseTemplate('S')!;
    const seatRows = this.db
      .prepare(
        `SELECT s.id
         FROM student_seats s
         WHERE s.session_id = ?
         ORDER BY s.station_no ASC, s.turn_slot ASC, s.group_no ASC`
      )
      .all(session.id) as Row[];

    const seats: SeatDetail[] = [];
    for (const row of seatRows) {
      const detail = this.getSeatDetail(String(row.id));
      if (detail) seats.push(detail);
    }

    const totalSeats = seats.length;
    const stationsCount = new Set(seats.map((d) => d.seat.stationNo || d.seat.groupNo)).size;
    // 校准真实改稿率：排除教师安全重绘（teacher_safe_regen），只计学生主动二次迭代
    const revisedSeatsCount = seats.filter((d) => {
      const studentVers = (d.creation?.versions ?? []).filter((v) => v.origin !== 'teacher_safe_regen');
      return studentVers.length >= 2;
    }).length;
    const pendingAlertsCount = seats.filter(
      (d) => d.seat.status === 'review' || d.seat.status === 'help'
    ).length;
    const peerFeedbacksCount = seats.reduce((acc, d) => acc + (d.peerFeedbacks?.length ?? 0), 0);

    const metrics: TeacherMetrics = {
      totalSeats,
      stationsCount,
      revisedSeatsCount,
      revisedRatePercent: totalSeats > 0 ? Math.round((revisedSeatsCount / totalSeats) * 100) : 0,
      asrCorrectionCount: session.asrCorrectionCount,
      safetyBlockCount: session.safetyBlockCount,
      apiCostCents: session.apiCostCents,
      pendingAlertsCount,
      peerFeedbacksCount,
    };

    return { session, template, seats, metrics };
  }

  joinOrCreateSeat(
    sessionId: string,
    input: { nickname?: string; partnerNickname?: string; stationNo?: number; turnSlot?: TurnSlot }
  ): SeatDetail | null {
    const session = this.findSession(sessionId);
    if (!session) return null;

    const countRow = this.db
      .prepare('SELECT COALESCE(MAX(group_no), 0) AS max_group, COALESCE(MAX(station_no), 0) AS max_station FROM student_seats WHERE session_id = ?')
      .get(session.id) as Row;
    const groupNo = Number(countRow.max_group ?? 0) + 1;
    const stationNo = input.stationNo && input.stationNo > 0 ? input.stationNo : Number(countRow.max_station ?? 0) + 1;
    const turnSlot: TurnSlot = input.turnSlot === 'B' ? 'B' : 'A';

    const now = new Date().toISOString();
    const nickname =
      input.nickname?.trim() || ANONYMOUS_NICKNAMES[(groupNo * 2 - 2) % ANONYMOUS_NICKNAMES.length]!;
    const partnerNickname =
      input.partnerNickname?.trim() || ANONYMOUS_NICKNAMES[(groupNo * 2 - 1) % ANONYMOUS_NICKNAMES.length]!;

    const profileId = uid('prof');
    const anonCode = this.generateUniqueAnonCode();
    this.db
      .prepare(
        `INSERT INTO growth_profiles (id, anon_code, nickname, interest_memory_json, created_at)
         VALUES (?, ?, ?, '[]', ?)`
      )
      .run(profileId, anonCode, nickname, now);

    const seatId = uid('seat');
    const tpl = getCourseTemplate(session.templateCode);
    this.db
      .prepare(
        `INSERT INTO student_seats (
          id, session_id, group_no, station_no, turn_slot, growth_profile_id, nickname, partner_nickname,
          current_role, step, quota_used, extra_quota, status, work_title, status_note, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'director', 1, 0, 0, 'active', ?, ?, ?)`
      )
      .run(
        seatId,
        session.id,
        groupNo,
        stationNo,
        turnSlot,
        profileId,
        nickname,
        partnerNickname,
        tpl?.title ?? '我的 AI 创意作品',
        turnSlot === 'B' ? '下半场接力入座，独立开启你的专属作品' : '已入座，正在绘制纸面草图',
        now
      );

    const creationId = uid('cr');
    this.db
      .prepare(
        `INSERT INTO creations (id, seat_id, growth_profile_id, source_product, template_code, title, sketch_url, is_final, created_at, updated_at)
         VALUES (?, ?, ?, 'class', ?, ?, ?, 0, ?, ?)`
      )
      .run(
        creationId,
        seatId,
        profileId,
        session.templateCode,
        tpl?.title ?? '我的 AI 创意作品',
        tpl?.demoSketchUrl ?? '/demo/sketch.jpg',
        now,
        now
      );

    return this.getSeatDetail(seatId);
  }

  /**
   * 俱乐部批量建工位：在事务内为每个物理工位建立 A/B 两名孩子的独立席位与独立 SZ 成长档案
   */
  createClubStations(sessionId: string, stationCount: number): SeatDetail[] {
    const safeCount = Math.max(1, Math.min(8, Math.round(stationCount)));
    const created: SeatDetail[] = [];
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (let st = 1; st <= safeCount; st += 1) {
        const nickA = ANONYMOUS_NICKNAMES[(st * 2 - 2) % ANONYMOUS_NICKNAMES.length]!;
        const nickB = ANONYMOUS_NICKNAMES[(st * 2 - 1) % ANONYMOUS_NICKNAMES.length]!;
        const seatA = this.joinOrCreateSeat(sessionId, {
          nickname: nickA,
          partnerNickname: nickB,
          stationNo: st,
          turnSlot: 'A',
        });
        const seatB = this.joinOrCreateSeat(sessionId, {
          nickname: nickB,
          partnerNickname: nickA,
          stationNo: st,
          turnSlot: 'B',
        });
        if (seatA) created.push(seatA);
        if (seatB) created.push(seatB);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return created;
  }

  /**
   * 物理工位 A/B 导演独立接力：幂等找到或按需创建同工位搭档的独立席位与独立 SZ 成长档案（零串写、零覆盖）
   */
  relayStationSeat(seatId: string): { activeSeat: SeatDetail; partnerSeat: SeatDetail; created: boolean } | null {
    const current = this.getSeatDetail(seatId);
    if (!current) return null;

    const targetTurn: TurnSlot = current.seat.turnSlot === 'A' ? 'B' : 'A';
    const existingRow = this.db
      .prepare(
        `SELECT id FROM student_seats
         WHERE session_id = ? AND station_no = ? AND turn_slot = ?
         LIMIT 1`
      )
      .get(current.seat.sessionId, current.seat.stationNo, targetTurn) as Row | undefined;

    if (existingRow) {
      const partner = this.getSeatDetail(String(existingRow.id))!;
      return { activeSeat: current, partnerSeat: partner, created: false };
    }

    const partner = this.joinOrCreateSeat(current.seat.sessionId, {
      nickname: current.seat.partnerNickname,
      partnerNickname: current.seat.nickname,
      stationNo: current.seat.stationNo,
      turnSlot: targetTurn,
    });
    if (!partner) return null;
    return { activeSeat: current, partnerSeat: partner, created: true };
  }

  /**
   * 教师幂等切换全班轮次（A 轮 / B 轮）：重复点击不会把已进 B 轮的小组误翻回 A 轮
   */
  switchSessionTurn(sessionId: string, targetTurn: TurnSlot): { session: ClassSession; seats: SeatDetail[] } | null {
    const session = this.findSession(sessionId);
    if (!session) return null;

    const stationRows = this.db
      .prepare(
        `SELECT DISTINCT station_no FROM student_seats WHERE session_id = ? ORDER BY station_no ASC`
      )
      .all(session.id) as Row[];

    if (targetTurn === 'B') {
      for (const stRow of stationRows) {
        const stNo = Number(stRow.station_no);
        const hasB = this.db
          .prepare(
            `SELECT id FROM student_seats WHERE session_id = ? AND station_no = ? AND turn_slot = 'B' LIMIT 1`
          )
          .get(session.id, stNo);
        if (!hasB) {
          const seatA = this.db
            .prepare(
              `SELECT id FROM student_seats WHERE session_id = ? AND station_no = ? AND turn_slot = 'A' LIMIT 1`
            )
            .get(session.id, stNo) as Row | undefined;
          if (seatA) {
            this.relayStationSeat(String(seatA.id));
          }
        }
      }
    }

    const updatedSession = this.updateSession(session.id, { activeTurn: targetTurn })!;
    const overview = this.getSessionOverview(session.id)!;
    return { session: updatedSession, seats: overview.seats };
  }

  updateCreationConstraints(
    seatId: string,
    patch: {
      constraintsState?: Record<string, ConstraintCheckState>;
      reviewVerdict?: ReviewVerdict | null;
    }
  ): SeatDetail | null {
    const detail = this.getSeatDetail(seatId);
    if (!detail?.creation) return null;

    const now = new Date().toISOString();
    const nextState =
      patch.constraintsState !== undefined
        ? { ...(detail.creation.constraintsState ?? {}), ...patch.constraintsState }
        : detail.creation.constraintsState ?? {};
    const nextVerdict =
      patch.reviewVerdict !== undefined ? patch.reviewVerdict : detail.creation.reviewVerdict ?? null;

    this.db
      .prepare(
        `UPDATE creations
         SET constraints_state_json = ?, review_verdict = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(JSON.stringify(nextState), nextVerdict, now, detail.creation.id);

    return this.getSeatDetail(seatId);
  }

  addPeerFeedback(input: {
    sessionId: string;
    targetSeatId: string;
    targetCreationId: string;
    fromSeatId: string;
    fromNickname: string;
    reactionCode: PeerReactionCode;
    questionCode?: PeerQuestionCode;
  }): { feedback: PeerFeedbackItem; inserted: boolean; targetDetail: SeatDetail } {
    const now = new Date().toISOString();
    const existing = this.db
      .prepare(
        `SELECT id FROM peer_feedbacks WHERE target_creation_id = ? AND from_seat_id = ?`
      )
      .get(input.targetCreationId, input.fromSeatId) as Row | undefined;

    let feedbackId: string;
    let inserted = false;
    if (existing) {
      feedbackId = String(existing.id);
      this.db
        .prepare(
          `UPDATE peer_feedbacks
           SET from_nickname = ?, reaction_code = ?, question_code = ?, created_at = ?
           WHERE id = ?`
        )
        .run(
          input.fromNickname,
          input.reactionCode,
          input.questionCode ?? null,
          now,
          feedbackId
        );
    } else {
      feedbackId = uid('pfb');
      inserted = true;
      this.db
        .prepare(
          `INSERT INTO peer_feedbacks (
            id, session_id, target_creation_id, target_seat_id, from_seat_id,
            from_nickname, reaction_code, question_code, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          feedbackId,
          input.sessionId,
          input.targetCreationId,
          input.targetSeatId,
          input.fromSeatId,
          input.fromNickname,
          input.reactionCode,
          input.questionCode ?? null,
          now
        );

      // 仅首次提交时递增贴纸数，且严禁替未定稿作品自动伪造提交展示
      const hasRef = this.db
        .prepare('SELECT 1 FROM reflections WHERE creation_id = ?')
        .get(input.targetCreationId);
      if (hasRef) {
        this.db
          .prepare('UPDATE reflections SET stickers_count = stickers_count + 1, updated_at = ? WHERE creation_id = ?')
          .run(now, input.targetCreationId);
      }
    }

    const fbRow = this.db.prepare('SELECT * FROM peer_feedbacks WHERE id = ?').get(feedbackId) as Row;
    return {
      feedback: this.mapPeerFeedback(fbRow),
      inserted,
      targetDetail: this.getSeatDetail(input.targetSeatId)!,
    };
  }

  updateSeat(
    seatId: string,
    patch: Partial<{
      step: 1 | 2 | 3 | 4;
      swapRoles: boolean;
      addQuota: number;
      status: SeatStatus;
      workTitle: string;
      statusNote: string;
      helperRequestText: string | null;
      helperPushedText: string | null;
    }>
  ): SeatDetail | null {
    const detail = this.getSeatDetail(seatId);
    if (!detail) return null;

    const s = detail.seat;
    const now = new Date().toISOString();

    const nickname = patch.swapRoles ? s.partnerNickname : s.nickname;
    const partnerNickname = patch.swapRoles ? s.nickname : s.partnerNickname;
    const currentRole: StudentRole = patch.swapRoles
      ? s.currentRole === 'director'
        ? 'inspector'
        : 'director'
      : s.currentRole;

    const extraQuota = s.extraQuota + (patch.addQuota ?? 0);
    const step = patch.step ?? s.step;
    const status = patch.status ?? s.status;
    const workTitle = patch.workTitle ?? s.workTitle;
    const statusNote = patch.statusNote ?? s.statusNote;
    const helperRequestText =
      patch.helperRequestText !== undefined ? patch.helperRequestText : s.helperRequestText;
    const helperPushedText =
      patch.helperPushedText !== undefined ? patch.helperPushedText : s.helperPushedText;

    this.db
      .prepare(
        `UPDATE student_seats
         SET nickname = ?, partner_nickname = ?, current_role = ?, step = ?,
             extra_quota = ?, status = ?, work_title = ?, status_note = ?,
             helper_request_text = ?, helper_pushed_text = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        nickname,
        partnerNickname,
        currentRole,
        step,
        extraQuota,
        status,
        workTitle,
        statusNote,
        helperRequestText,
        helperPushedText,
        now,
        s.id
      );

    if (patch.workTitle && detail.creation) {
      this.db
        .prepare('UPDATE creations SET title = ?, updated_at = ? WHERE id = ?')
        .run(patch.workTitle, now, detail.creation.id);
    }

    return this.getSeatDetail(s.id);
  }

  saveSketch(seatId: string, sketchUrl: string): SeatDetail | null {
    const detail = this.getSeatDetail(seatId);
    if (!detail) return null;
    const now = new Date().toISOString();

    if (detail.creation) {
      this.db
        .prepare('UPDATE creations SET sketch_url = ?, updated_at = ? WHERE id = ?')
        .run(sketchUrl, now, detail.creation.id);
    } else {
      const session = this.findSession(detail.seat.sessionId)!;
      this.db
        .prepare(
          `INSERT INTO creations (id, seat_id, growth_profile_id, source_product, template_code, title, sketch_url, is_final, created_at, updated_at)
           VALUES (?, ?, ?, 'class', ?, ?, ?, 0, ?, ?)`
        )
        .run(
          uid('cr'),
          detail.seat.id,
          detail.seat.growthProfileId,
          session.templateCode,
          detail.seat.workTitle || '我的创意草图',
          sketchUrl,
          now,
          now
        );
    }

    this.db
      .prepare(`UPDATE student_seats SET status_note = ?, updated_at = ? WHERE id = ?`)
      .run('已录入纸面手绘草图，准备进入语音表达', now, seatId);

    return this.getSeatDetail(seatId);
  }

  addCreationVersion(
    seatId: string,
    input: {
      rawAsrText?: string;
      confirmedText: string;
      critiqueReason?: string;
      outputUrl?: string;
      htmlCode?: string;
      comicPanels?: ComicPanel[];
      auditStatus: AuditStatus;
      auditNote?: string;
      origin?: CreationVersionOrigin;
      provider: AiProviderName;
      templateCode: TemplateCode;
    }
  ): { detail: SeatDetail; version: CreationVersion } {
    const detail = this.getSeatDetail(seatId);
    if (!detail) throw new Error('席位不存在');

    const now = new Date().toISOString();
    let creationId = detail.creation?.id;
    if (!creationId) {
      creationId = uid('cr');
      const tpl = getCourseTemplate(input.templateCode);
      this.db
        .prepare(
          `INSERT INTO creations (id, seat_id, growth_profile_id, source_product, template_code, title, sketch_url, is_final, created_at, updated_at)
           VALUES (?, ?, ?, 'class', ?, ?, ?, 0, ?, ?)`
        )
        .run(
          creationId,
          detail.seat.id,
          detail.seat.growthProfileId,
          input.templateCode,
          detail.seat.workTitle || tpl?.title || 'AI 创意作品',
          tpl?.demoSketchUrl ?? '/demo/sketch.jpg',
          now,
          now
        );
    } else {
      this.db
        .prepare('UPDATE creations SET template_code = ?, updated_at = ? WHERE id = ?')
        .run(input.templateCode, now, creationId);
    }

    const maxVerRow = this.db
      .prepare('SELECT COALESCE(MAX(version_no), 0) AS max_ver FROM creation_versions WHERE creation_id = ?')
      .get(creationId) as Row;
    const versionNo = Number(maxVerRow.max_ver ?? 0) + 1;
    const versionId = uid('ver');

    this.db
      .prepare(
        `INSERT INTO creation_versions (
          id, creation_id, version_no, raw_asr_text, confirmed_text, critique_reason,
          output_url, html_code, comic_panels_json, audit_status, audit_note, provider, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        versionId,
        creationId,
        versionNo,
        input.rawAsrText ?? null,
        input.confirmedText,
        input.critiqueReason ?? null,
        input.outputUrl ?? null,
        input.htmlCode ?? null,
        input.comicPanels ? JSON.stringify(input.comicPanels) : null,
        input.auditStatus,
        input.auditNote ?? null,
        input.provider,
        now
      );

    const nextSeatStatus: SeatStatus = input.auditStatus === 'pending' ? 'review' : 'active';
    const nextNote =
      input.auditStatus === 'pending'
        ? input.auditNote || '严审模式：作品已生成，等待教师审核放行'
        : versionNo >= 2
          ? `已完成第 ${versionNo} 版定向迭代打磨`
          : '已生成 V1 初稿，请对照草图寻找破绽';

    this.db
      .prepare(
        `UPDATE student_seats
         SET quota_used = quota_used + 1, step = 3, status = ?, status_note = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(nextSeatStatus, nextNote, now, seatId);

    const updated = this.getSeatDetail(seatId)!;
    // V3-5 仅在学生自主改稿（非教师安全重绘/示范）时自动评估实绩徽章
    if ((input.origin ?? 'student') === 'student') {
      this.evaluateAndSyncEvidenceBadges(updated.seat.growthProfileId);
    }
    const createdVersion = updated.creation!.versions.find((v) => v.id === versionId)!;
    return { detail: updated, version: createdVersion };
  }

  reviewVersion(
    seatId: string,
    versionNo: number,
    decision: {
      approved: boolean;
      safeReplacementUrl?: string;
      note?: string;
      rejectWithoutReplacement?: boolean;
    }
  ): SeatDetail | null {
    const detail = this.getSeatDetail(seatId);
    if (!detail?.creation) return null;

    const now = new Date().toISOString();
    const target = detail.creation.versions.find((v) => v.versionNo === versionNo);
    if (!target) return null;

    if (decision.approved) {
      this.db
        .prepare(`UPDATE creation_versions SET audit_status = 'approved', audit_note = ? WHERE id = ?`)
        .run(decision.note || '教师已人工复核放行', target.id);
      this.db
        .prepare(`UPDATE student_seats SET status = 'active', status_note = ?, updated_at = ? WHERE id = ?`)
        .run('教师已审核放行，可继续打磨或定稿', now, seatId);
    } else if (decision.rejectWithoutReplacement) {
      // 漫画或沙箱网页缺失安全替换物时，绝不可保留违规原内容并置 approved
      this.db
        .prepare(
          `UPDATE creation_versions
           SET audit_status = 'rejected', html_code = NULL, comic_panels_json = NULL, output_url = NULL,
               origin = 'teacher_safe_regen', audit_note = ?
           WHERE id = ?`
        )
        .run(decision.note || '教师已驳回未通过审核的内容，请调整提示后重新生成', target.id);
      this.db
        .prepare(`UPDATE student_seats SET status = 'active', status_note = ?, updated_at = ? WHERE id = ?`)
        .run('该版本未通过安全审核，已拦截，请修改描述后重新创作', now, seatId);
    } else {
      this.db
        .prepare(
          `UPDATE creation_versions
           SET audit_status = 'approved', output_url = COALESCE(?, output_url),
               origin = 'teacher_safe_regen', audit_note = ?
           WHERE id = ?`
        )
        .run(decision.safeReplacementUrl ?? null, decision.note || '教师已拦截异常图并完成安全重绘', target.id);
      this.db
        .prepare(`UPDATE student_seats SET status = 'active', status_note = ?, updated_at = ? WHERE id = ?`)
        .run('已拦截异常画面并自动安全重绘，请孩子继续核对', now, seatId);
    }

    return this.getSeatDetail(seatId);
  }

  saveReflection(
    seatId: string,
    input: {
      ideaText: string;
      aiHelpText: string;
      myChangeText: string;
      voiceAudioUrl?: string;
      voiceDurationSec?: number;
      submittedToShowcase?: boolean;
    }
  ): SeatDetail | null {
    const detail = this.getSeatDetail(seatId);
    if (!detail?.creation) return null;

    const now = new Date().toISOString();
    const existing = detail.reflection;
    const voiceUrl = input.voiceAudioUrl ?? existing?.voiceAudioUrl ?? null;
    const voiceDur = input.voiceDurationSec ?? existing?.voiceDurationSec ?? 13;
    const stickers = existing?.stickersCount ?? 0;
    const badge = existing?.teacherBadge || HONOR_BADGES[0];
    const comment =
      existing?.teacherComment ||
      '孩子主动完成了从草图构思到抓错改稿的闭环，展现出清晰的人机协作与独立判断能力。';
    const submitted = input.submittedToShowcase ?? existing?.submittedToShowcase ?? false;

    this.db
      .prepare(
        `INSERT INTO reflections (
          creation_id, idea_text, ai_help_text, my_change_text,
          voice_audio_url, voice_duration_sec, stickers_count,
          teacher_badge, teacher_comment, submitted_to_showcase, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(creation_id) DO UPDATE SET
          idea_text = excluded.idea_text,
          ai_help_text = excluded.ai_help_text,
          my_change_text = excluded.my_change_text,
          voice_audio_url = excluded.voice_audio_url,
          voice_duration_sec = excluded.voice_duration_sec,
          submitted_to_showcase = excluded.submitted_to_showcase,
          updated_at = excluded.updated_at`
      )
      .run(
        detail.creation.id,
        input.ideaText,
        input.aiHelpText,
        input.myChangeText,
        voiceUrl,
        voiceDur,
        stickers,
        badge,
        comment,
        submitted ? 1 : 0,
        now
      );

    if (submitted) {
      this.db
        .prepare('UPDATE creations SET is_final = 1, updated_at = ? WHERE id = ?')
        .run(now, detail.creation.id);
      this.db
        .prepare(`UPDATE student_seats SET step = 4, status = 'done', status_note = ?, updated_at = ? WHERE id = ?`)
        .run('已提交三问复盘与童声宣言至大屏发布会', now, seatId);
      this.db
        .prepare('UPDATE class_sessions SET active_showcase_seat_id = ? WHERE id = ?')
        .run(seatId, detail.seat.sessionId);
    }

    this.evaluateAndSyncEvidenceBadges(detail.seat.growthProfileId);
    return this.getSeatDetail(seatId);
  }

  incrementSticker(seatId: string): SeatDetail | null {
    const detail = this.getSeatDetail(seatId);
    if (!detail?.creation) return null;

    const now = new Date().toISOString();
    if (!detail.reflection) {
      // 安全修复：给未提交复盘的作品送贴纸绝不可替孩子伪造定稿并强占大屏
      const hasApprovedVersion = detail.creation.versions.some((v) => v.auditStatus === 'approved');
      if (!hasApprovedVersion) {
        return detail;
      }
      this.saveReflection(seatId, {
        ideaText: detail.seat.workTitle,
        aiHelpText: '',
        myChangeText: '',
        submittedToShowcase: false,
      });
    }

    this.db
      .prepare('UPDATE reflections SET stickers_count = stickers_count + 1, updated_at = ? WHERE creation_id = ?')
      .run(now, detail.creation.id);

    return this.getSeatDetail(seatId);
  }

  updateAward(
    seatId: string,
    patch: { teacherBadge?: string; teacherComment?: string }
  ): SeatDetail | null {
    const detail = this.getSeatDetail(seatId);
    if (!detail?.creation) return null;

    const now = new Date().toISOString();
    if (!detail.reflection) {
      this.saveReflection(seatId, {
        ideaText: detail.seat.workTitle,
        aiHelpText: 'AI 协助完成了初版画面。',
        myChangeText: '我完成了定向抓错与优化。',
      });
    }

    const current = this.getSeatDetail(seatId)!.reflection!;
    this.db
      .prepare('UPDATE reflections SET teacher_badge = ?, teacher_comment = ?, updated_at = ? WHERE creation_id = ?')
      .run(
        patch.teacherBadge ?? current.teacherBadge,
        patch.teacherComment ?? current.teacherComment,
        now,
        detail.creation.id
      );

    return this.getSeatDetail(seatId);
  }

  getGrowthArchive(codeOrId: string): GrowthArchiveView | null {
    const key = codeOrId.trim();
    const profRow = this.db
      .prepare('SELECT * FROM growth_profiles WHERE id = ? OR UPPER(anon_code) = UPPER(?)')
      .get(key, key) as Row | undefined;
    if (!profRow) return null;

    const profile: GrowthProfile = {
      id: String(profRow.id),
      anonCode: String(profRow.anon_code),
      nickname: String(profRow.nickname),
      interestMemory: JSON.parse(String(profRow.interest_memory_json || '[]')) as string[],
      ageBand: String(profRow.age_band || 'senior') === 'junior' ? 'junior' : 'senior',
      badges: (() => {
        try {
          const parsed = JSON.parse(String(profRow.badges_json || '[]')) as MakerBadgeRecord[];
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      })(),
      createdAt: String(profRow.created_at),
    };

    const creationRows = this.db
      .prepare(
        `SELECT c.*, cs.title AS session_title
         FROM creations c
         LEFT JOIN student_seats ss ON ss.id = c.seat_id
         LEFT JOIN class_sessions cs ON cs.id = ss.session_id
         WHERE c.growth_profile_id = ?
         ORDER BY c.created_at DESC`
      )
      .all(profile.id) as Row[];

    const items: GrowthArchiveItem[] = creationRows
      .map((row) => {
        const rawCreation = this.mapCreation(row);
        // 家长公开画册严审防泄图：只呈现已审核通过的版本
        const approvedVersions = rawCreation.versions.filter((v) => v.auditStatus === 'approved');
        const creation: Creation = {
          ...rawCreation,
          versions: approvedVersions,
        };
        const refRow = this.db
          .prepare('SELECT * FROM reflections WHERE creation_id = ?')
          .get(creation.id) as Row | undefined;
        return {
          creation,
          reflection: this.mapReflection(refRow),
          sessionTitle: row.session_title ? String(row.session_title) : undefined,
          peerFeedbacks: this.listPeerFeedbacksByCreation(creation.id),
        };
      })
      .filter((item) => item.creation.versions.length > 0 || item.creation.sourceProduct === 'home');

    return { profile, items };
  }

  syncHomeCreation(
    codeOrId: string,
    input: {
      title: string;
      templateCode: TemplateCode;
      confirmedText: string;
      critiqueReason?: string;
      outputUrl?: string;
      htmlCode?: string;
      ideaText?: string;
      myChangeText?: string;
    }
  ): GrowthArchiveView | null {
    const archive = this.getGrowthArchive(codeOrId);
    if (!archive) return null;

    const now = new Date().toISOString();
    const creationId = uid('cr_home');
    this.db
      .prepare(
        `INSERT INTO creations (id, seat_id, growth_profile_id, source_product, template_code, title, sketch_url, is_final, created_at, updated_at)
         VALUES (?, NULL, ?, 'home', ?, ?, '/demo/home-cam.jpg', 1, ?, ?)`
      )
      .run(creationId, archive.profile.id, input.templateCode, input.title, now, now);

    this.db
      .prepare(
        `INSERT INTO creation_versions (id, creation_id, version_no, raw_asr_text, confirmed_text, critique_reason, output_url, html_code, audit_status, provider, created_at)
         VALUES (?, ?, 1, ?, ?, ?, ?, ?, 'approved', 'mock', ?)`
      )
      .run(
        uid('ver'),
        creationId,
        input.confirmedText,
        input.confirmedText,
        input.critiqueReason ?? null,
        input.outputUrl ?? '/demo/v2.jpg',
        input.htmlCode ?? null,
        now
      );

    this.db
      .prepare(
        `INSERT INTO reflections (creation_id, idea_text, ai_help_text, my_change_text, voice_audio_url, voice_duration_sec, stickers_count, teacher_badge, teacher_comment, submitted_to_showcase, updated_at)
         VALUES (?, ?, ?, ?, NULL, 12, 1, '居家自主创客', ?, 0, ?)`
      )
      .run(
        creationId,
        input.ideaText || `居家 1 对 1 创作：${input.title}`,
        '通过 Qwen Live 识别书桌手绘草图，后台白名单沙箱异步生成互动作品。',
        input.myChangeText || '中途实时打断要求把烟花改为金色，并坚持答错只给线索不直接报答案。',
        '居家伴学模式下依然保持主动设定规则与反思，未触发偷懒抄答案行为。',
        now
      );

    return this.getGrowthArchive(archive.profile.id);
  }

  updateProfileMemory(codeOrId: string, memories: string[]): GrowthProfile | null {
    const archive = this.getGrowthArchive(codeOrId);
    if (!archive) return null;

    const clean = memories.map((m) => m.trim()).filter(Boolean).slice(0, 12);
    this.db
      .prepare('UPDATE growth_profiles SET interest_memory_json = ? WHERE id = ?')
      .run(JSON.stringify(clean), archive.profile.id);

    return this.getGrowthArchive(archive.profile.id)?.profile ?? null;
  }

  /** V3-5 无损两档轻分龄更新（senior | junior，跨 Class/Home 随档案继承，绝不采集生日年龄） */
  updateProfileAgeBand(codeOrId: string, ageBand: AgeBand): GrowthProfile | null {
    const row = this.findProfileRow(codeOrId);
    if (!row) return null;
    const profileId = String(row.id);
    const normalized: AgeBand = ageBand === 'junior' ? 'junior' : 'senior';
    this.db.prepare('UPDATE growth_profiles SET age_band = ? WHERE id = ?').run(normalized, profileId);
    return this.getGrowthArchive(profileId)?.profile ?? null;
  }

  /** V3-5 幂等授予克制创客实绩印章（按 badge.id 去重，零货币、零换装、零榜单） */
  awardMakerBadgeIdempotent(codeOrId: string, badge: MakerBadgeRecord): MakerBadgeRecord[] {
    const row = this.findProfileRow(codeOrId);
    if (!row) return [];
    const profileId = String(row.id);
    let current: MakerBadgeRecord[] = [];
    try {
      const parsed = JSON.parse(String(row.badges_json || '[]')) as MakerBadgeRecord[];
      if (Array.isArray(parsed)) current = parsed;
    } catch {
      current = [];
    }
    if (current.some((b) => b.id === badge.id)) {
      return current;
    }
    const next = [...current, badge];
    this.db.prepare('UPDATE growth_profiles SET badges_json = ? WHERE id = ?').run(JSON.stringify(next), profileId);
    return next;
  }

  /**
   * V3-5 证据驱动实绩印章同步：
   * - 初稿质检官：严禁将 teacher_safe_regen / demo 计入，仅在孩子自主改稿（origin='student', version_no>=2）时授予
   * - 连创记录：按北京时间近 7 天统计创作活跃天数，绝不惩罚断签
   * - 独立思考守卫者：主动保留 V1 或写下真实改稿反思
   */
  evaluateAndSyncEvidenceBadges(codeOrId: string): MakerBadgeRecord[] {
    const row = this.findProfileRow(codeOrId);
    if (!row) return [];
    const profileId = String(row.id);
    const nowIso = new Date().toISOString();

    const studentRevRow = this.db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM creation_versions v
         JOIN creations c ON c.id = v.creation_id
         WHERE c.growth_profile_id = ?
           AND v.version_no >= 2
           AND COALESCE(v.origin, 'student') = 'student'`
      )
      .get(profileId) as Row | undefined;
    if (Number(studentRevRow?.cnt ?? 0) >= 1) {
      this.awardMakerBadgeIdempotent(profileId, {
        id: 'first_draft_inspector',
        title: '初稿质检官',
        subtitle: '不盲从 AI 初稿，亲手找出破绽完成自主改稿',
        earnedAt: nowIso,
        evidenceNote: '已通过真实自主二次迭代校验（排除示范与教师重绘）',
      });
    }

    const independentRow = this.db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM creations c
         LEFT JOIN reflections r ON r.creation_id = c.id
         WHERE c.growth_profile_id = ?
           AND (c.review_verdict = 'keep_v1' OR LENGTH(TRIM(COALESCE(r.my_change_text, ''))) >= 6)`
      )
      .get(profileId) as Row | undefined;
    if (Number(independentRow?.cnt ?? 0) >= 1) {
      this.awardMakerBadgeIdempotent(profileId, {
        id: 'independent_thinker',
        title: '独立思考守卫者',
        subtitle: '敢坚持自己的导演判断并清晰讲出修改理由',
        earnedAt: nowIso,
        evidenceNote: '已完成独立验收或三问导演反思',
      });
    }

    // 北京时间（UTC+8）近 7 天不惩罚断签的活跃创作天数统计
    const sevenDaysAgoUtc = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const recentCreationRows = this.db
      .prepare(`SELECT created_at FROM creations WHERE growth_profile_id = ? AND created_at >= ?`)
      .all(profileId, sevenDaysAgoUtc) as Row[];
    const beijingDays = new Set<string>();
    for (const r of recentCreationRows) {
      const ms = Date.parse(String(r.created_at));
      if (!Number.isNaN(ms)) {
        beijingDays.add(new Date(ms + 8 * 60 * 60 * 1000).toISOString().slice(0, 10));
      }
    }
    if (beijingDays.size >= 1) {
      this.awardMakerBadgeIdempotent(profileId, {
        id: 'active_creator_7d',
        title: `近 7 天创作 ${beijingDays.size} 天`,
        subtitle: '保持好奇心持续探索（按北京时间统计，无断签惩罚）',
        earnedAt: nowIso,
        evidenceNote: `近 7 天活跃创作日：${beijingDays.size} 天`,
      });
    }

    return this.getGrowthArchive(profileId)?.profile.badges ?? [];
  }

  /**
   * V3-6 分层家长私密信任面板数据（仅 PIN 鉴权后可访问，缺失统计诚实返回 null 供前端展示“未统计”）
   */
  getParentTrustSummary(codeOrId: string): ParentTrustSummary | null {
    const archive = this.getGrowthArchive(codeOrId);
    if (!archive) return null;
    const profileId = archive.profile.id;
    const guardrails = this.getHomeGuardrailSettings(profileId);
    if (!guardrails) return null;

    const auditRows = this.db
      .prepare(
        `SELECT layer, COUNT(*) AS cnt
         FROM audit_logs
         WHERE profile_id = ?
         GROUP BY layer`
      )
      .all(profileId) as Row[];

    const counts = new Map<string, number>();
    let totalProfileAuditEvents = 0;
    for (const r of auditRows) {
      const cnt = Number(r.cnt ?? 0);
      counts.set(String(r.layer), cnt);
      totalProfileAuditEvents += cnt;
    }

    const hasTelemetry = totalProfileAuditEvents > 0;
    const sumLayers = (layers: string[]) =>
      hasTelemetry ? layers.reduce((acc, l) => acc + (counts.get(l) ?? 0), 0) : null;

    return {
      profileCode: archive.profile.anonCode,
      nickname: archive.profile.nickname,
      ageBand: archive.profile.ageBand ?? 'senior',
      foregroundActiveMinutesToday: guardrails.usedMinutesToday,
      dailyLimitMinutes: guardrails.dailyLimitMinutes,
      usedCostCentsToday: guardrails.usedCostCentsToday,
      dailyCostCapCents: guardrails.dailyCostCapCents,
      protectionStats: {
        feynmanAntiCheatBlocked: sumLayers(['HOME_FEYNMAN_ANTI_CHEAT']),
        l1SafetyBlocked: sumLayers(['HOME_L1_SAFETY', 'RT_VOICE_L1_SAFETY', 'L1_SAFETY']),
        c1FaceOrSeatBlocked: sumLayers(['RT_VOICE_C1_FACE_GUARD', 'RT_VOICE_C1_SEAT_GUARD']),
        toolWhitelistBlocked: sumLayers(['HOME_TOOL_WHITELIST']),
      },
      badges: archive.profile.badges ?? ([] as Array<MakerBadgeRecord & { id: MakerBadgeId }>),
      privacyGuarantees: [
        '全程匿名代号建档，零真实姓名、零手机号、零生日、零人脸特征库',
        '居家实时音视频流仅内存流转，零原音视频落盘留存',
        '分享长图与公开画册剔除私密账单与拦截计数，仅在 PIN 信任面板内对家长可见',
      ],
      generatedAt: new Date().toISOString(),
    };
  }

  private getTodayIsoPrefix(): string {
    // 使用北京时间（UTC+8）自然日统计每日伴学时长与费用封顶
    const cnDate = new Date(Date.now() + 8 * 60 * 60 * 1000);
    return cnDate.toISOString().slice(0, 10);
  }

  private findProfileRow(codeOrId: string): Row | undefined {
    const key = codeOrId.trim();
    return this.db
      .prepare('SELECT * FROM growth_profiles WHERE id = ? OR UPPER(anon_code) = UPPER(?)')
      .get(key, key) as Row | undefined;
  }

  ensureProfileDefaultPin(profileId: string): void {
    const row = this.db
      .prepare('SELECT parent_pin_hash FROM growth_profiles WHERE id = ?')
      .get(profileId) as Row | undefined;
    if (row && !row.parent_pin_hash) {
      this.db
        .prepare('UPDATE growth_profiles SET parent_pin_hash = ? WHERE id = ?')
        .run(hashParentPin('1234'), profileId);
    }
  }

  verifyProfilePin(codeOrId: string, pin: string): { valid: boolean; profileId?: string } {
    const row = this.findProfileRow(codeOrId);
    if (!row) return { valid: false };
    const profileId = String(row.id);
    if (!row.parent_pin_hash) {
      this.ensureProfileDefaultPin(profileId);
    }
    const fresh = this.findProfileRow(profileId)!;
    const valid = verifyParentPinHash(pin.trim(), fresh.parent_pin_hash ? String(fresh.parent_pin_hash) : null);
    return { valid, profileId };
  }

  getHomeGuardrailSettings(codeOrId: string): HomeGuardrailSettings | null {
    const row = this.findProfileRow(codeOrId);
    if (!row) return null;

    const profileId = String(row.id);
    if (!row.parent_pin_hash) {
      this.ensureProfileDefaultPin(profileId);
    }

    const dailyLimitMinutes = Math.max(5, Number(row.daily_limit_minutes ?? 30));
    const dailyCostCapCents = Math.max(100, Number(row.daily_cost_cap_cents ?? 500));

    // 聚合当日居家伴学累计时长与费用（按北京时间今日零点起算）
    const todayPrefix = this.getTodayIsoPrefix();
    const todayStartUtc = new Date(`${todayPrefix}T00:00:00+08:00`).toISOString();

    const usageRow = this.db
      .prepare(
        `SELECT COALESCE(SUM(duration_sec), 0) AS total_sec,
                COALESCE(SUM(daily_cost_cents), 0) AS total_cost
         FROM home_live_sessions
         WHERE growth_profile_id = ? AND created_at >= ?`
      )
      .get(profileId, todayStartUtc) as Row;

    const totalSec = Number(usageRow.total_sec ?? 0);
    const usedMinutesToday = Math.round((totalSec / 60) * 10) / 10;
    const usedCostCentsToday = Number(usageRow.total_cost ?? 0);

    let limitReason: HomeGuardrailSettings['limitReason'] = 'none';
    if (usedMinutesToday >= dailyLimitMinutes) {
      limitReason = 'duration_exceeded';
    } else if (usedCostCentsToday >= dailyCostCapCents) {
      limitReason = 'cost_exceeded';
    }

    return {
      profileId,
      anonCode: String(row.anon_code),
      nickname: String(row.nickname),
      hasPin: true,
      dailyLimitMinutes,
      dailyCostCapCents,
      usedMinutesToday,
      usedCostCentsToday,
      limitReached: limitReason !== 'none',
      limitReason,
      allowedTools: HOME_ALLOWED_TOOLS,
      privacyRules: {
        shellDisabled: true,
        rawMediaDiskStorageDisabled: true,
        feynmanAntiCheatLocked: true,
      },
    };
  }

  getOrCreateActiveHomeSession(codeOrId: string, mode: HomeCompanionMode = 'create'): HomeSessionSummary | null {
    const row = this.findProfileRow(codeOrId);
    if (!row) return null;
    const profileId = String(row.id);

    const todayPrefix = this.getTodayIsoPrefix();
    const todayStartUtc = new Date(`${todayPrefix}T00:00:00+08:00`).toISOString();

    const existing = this.db
      .prepare(
        `SELECT * FROM home_live_sessions
         WHERE growth_profile_id = ? AND ended_at IS NULL AND created_at >= ?
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(profileId, todayStartUtc) as Row | undefined;

    if (existing) {
      return {
        id: String(existing.id),
        growthProfileId: String(existing.growth_profile_id),
        mode: (String(existing.mode || 'create') as HomeCompanionMode),
        durationSec: Number(existing.duration_sec ?? 0),
        dailyCostCents: Number(existing.daily_cost_cents ?? 0),
        summaryNotes: String(existing.summary_notes ?? ''),
        createdAt: String(existing.created_at),
        endedAt: existing.ended_at ? String(existing.ended_at) : undefined,
      };
    }

    const id = uid('home');
    const nowIso = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO home_live_sessions (id, growth_profile_id, mode, duration_sec, daily_cost_cents, summary_notes, created_at)
         VALUES (?, ?, ?, 0, 0, '居家 1 对 1 伴学会话进行中', ?)`
      )
      .run(id, profileId, mode, nowIso);

    return {
      id,
      growthProfileId: profileId,
      mode,
      durationSec: 0,
      dailyCostCents: 0,
      summaryNotes: '居家 1 对 1 伴学会话进行中',
      createdAt: nowIso,
    };
  }

  recordHomeUsage(
    sessionId: string,
    delta: { durationSec?: number; costCents?: number; mode?: HomeCompanionMode; summaryNotes?: string }
  ): HomeGuardrailSettings | null {
    const row = this.db
      .prepare('SELECT growth_profile_id, mode, summary_notes FROM home_live_sessions WHERE id = ?')
      .get(sessionId) as Row | undefined;
    if (!row) return null;

    const addSec = Math.max(0, Math.min(3600, Math.round(delta.durationSec ?? 0)));
    const addCost = Math.max(0, Math.min(5000, Math.round(delta.costCents ?? 0)));
    const nextMode = delta.mode ?? String(row.mode ?? 'create');
    const nextNotes = delta.summaryNotes ?? String(row.summary_notes ?? '');

    this.db
      .prepare(
        `UPDATE home_live_sessions
         SET duration_sec = duration_sec + ?,
             daily_cost_cents = daily_cost_cents + ?,
             mode = ?,
             summary_notes = ?
         WHERE id = ?`
      )
      .run(addSec, addCost, nextMode, nextNotes, sessionId);

    return this.getHomeGuardrailSettings(String(row.growth_profile_id));
  }

  updateHomeGuardrails(
    codeOrId: string,
    patch: { dailyLimitMinutes?: number; dailyCostCapCents?: number; newPin?: string }
  ): HomeGuardrailSettings | null {
    const row = this.findProfileRow(codeOrId);
    if (!row) return null;
    const profileId = String(row.id);

    const nextLimit =
      patch.dailyLimitMinutes !== undefined
        ? Math.max(5, Math.min(180, Math.round(patch.dailyLimitMinutes)))
        : Number(row.daily_limit_minutes ?? 30);
    const nextCap =
      patch.dailyCostCapCents !== undefined
        ? Math.max(100, Math.min(5000, Math.round(patch.dailyCostCapCents)))
        : Number(row.daily_cost_cap_cents ?? 500);

    if (patch.newPin && /^\d{4,6}$/.test(patch.newPin.trim())) {
      this.db
        .prepare(
          `UPDATE growth_profiles
           SET daily_limit_minutes = ?, daily_cost_cap_cents = ?, parent_pin_hash = ?
           WHERE id = ?`
        )
        .run(nextLimit, nextCap, hashParentPin(patch.newPin.trim()), profileId);
    } else {
      this.db
        .prepare(
          `UPDATE growth_profiles
           SET daily_limit_minutes = ?, daily_cost_cap_cents = ?
           WHERE id = ?`
        )
        .run(nextLimit, nextCap, profileId);
    }

    return this.getHomeGuardrailSettings(profileId);
  }

  clearHomeDailyUsageAndCache(codeOrId: string, clearMemory = true): HomeGuardrailSettings | null {
    const row = this.findProfileRow(codeOrId);
    if (!row) return null;
    const profileId = String(row.id);

    // 安全修复：清理缓存与兴趣记忆时严禁删除当日熔断账本行（防止绕过每日时长/费用限额）
    this.db
      .prepare(`UPDATE home_live_sessions SET summary_notes = '' WHERE growth_profile_id = ?`)
      .run(profileId);
    if (clearMemory) {
      this.db
        .prepare(`UPDATE growth_profiles SET interest_memory_json = '[]' WHERE id = ?`)
        .run(profileId);
    }

    return this.getHomeGuardrailSettings(profileId);
  }

  /**
   * 排练后一键安全还原 8429 演示课堂（不影响其他真实建课数据）
   */
  resetDemoSession(retentionDays = 7): SessionOverview {
    this.db.prepare(`DELETE FROM creations WHERE seat_id IN (SELECT id FROM student_seats WHERE session_id = 'sess_demo')`).run();
    this.db.prepare(`DELETE FROM class_sessions WHERE id = 'sess_demo'`).run();
    this.ensureDemoSeed(retentionDays);
    return this.getSessionOverview('sess_demo')!;
  }

  /**
   * 导出整场脱敏教学复盘汇总报告（不含任何真实姓名、手机号与正脸）
   */
  buildSessionReport(idOrCode: string): SessionExportReport | null {
    const overview = this.getSessionOverview(idOrCode);
    if (!overview) return null;

    const logs = this.db
      .prepare(
        `SELECT layer, action, detail, created_at
         FROM audit_logs
         WHERE session_id = ? OR session_id IS NULL
         ORDER BY created_at DESC LIMIT 20`
      )
      .all(overview.session.id) as Row[];

    return {
      exportedAt: new Date().toISOString(),
      privacyStatement:
        '本报告严格遵守未成年人匿名保护原则：全程仅含系统匿名代号与创意过程，不含真实姓名、学校、联系方式或人脸影像。',
      session: overview.session,
      templateTitle: `${overview.template.tag} · ${overview.template.title}`,
      metrics: overview.metrics,
      auditSummary: {
        totalLogs: logs.length,
        recentEvents: logs.map((l) => ({
          layer: String(l.layer),
          action: String(l.action),
          detail: String(l.detail),
          createdAt: String(l.created_at),
        })),
      },
      groups: overview.seats.map((d) => ({
        groupNo: d.seat.groupNo,
        anonCode: d.seat.anonCode,
        members: `${d.seat.nickname} & ${d.seat.partnerNickname}`,
        workTitle: d.seat.workTitle,
        versionsCount: d.creation?.versions.length ?? 0,
        revisionsCount: Math.max(0, (d.creation?.versions.length ?? 0) - 1),
        stickersCount: d.reflection?.stickersCount ?? 0,
        teacherBadge: d.reflection?.teacherBadge || HONOR_BADGES[0],
        ideaText: d.reflection?.ideaText || '',
        myChangeText: d.reflection?.myChangeText || '',
      })),
    };
  }

  getPersistedFeynmanBoard(codeOrId: string): FeynmanBoardState | null {
    const row = this.findProfileRow(codeOrId);
    if (!row) return null;
    const profileId = String(row.id);
    const hit = this.db
      .prepare(
        `SELECT board_state_json FROM home_live_sessions
         WHERE growth_profile_id = ? AND board_state_json IS NOT NULL AND board_state_json != ''
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(profileId) as Row | undefined;
    if (!hit?.board_state_json) return null;
    try {
      return JSON.parse(String(hit.board_state_json)) as FeynmanBoardState;
    } catch {
      return null;
    }
  }

  savePersistedFeynmanBoard(codeOrId: string, board: FeynmanBoardState): void {
    const session = this.getOrCreateActiveHomeSession(codeOrId, 'feynman');
    if (!session) return;
    this.db
      .prepare(`UPDATE home_live_sessions SET board_state_json = ? WHERE id = ?`)
      .run(JSON.stringify(board), session.id);
  }

  logAudit(entry: {
    sessionId?: string;
    seatId?: string;
    profileId?: string;
    layer: string;
    action: string;
    detail: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO audit_logs (id, session_id, seat_id, profile_id, layer, action, detail, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        uid('log'),
        entry.sessionId ?? null,
        entry.seatId ?? null,
        entry.profileId ?? null,
        entry.layer,
        entry.action,
        entry.detail.slice(0, 400),
        new Date().toISOString()
      );
  }

  // ==================== V2 rt-voice 操作幂等账本 & 有界时间线 ====================

  private mapRtOperation(row: Row): RtOperationRecord {
    return {
      operationId: String(row.operation_id),
      sessionId: String(row.session_id),
      profileId: String(row.profile_id),
      principalEpoch: Number(row.principal_epoch),
      scope: String(row.scope),
      generation: Number(row.generation),
      capabilityId: String(row.capability_id),
      argsHash: String(row.args_hash),
      status: String(row.status) as RtOperationRecord['status'],
      result: row.result_json ? (JSON.parse(String(row.result_json)) as Record<string, unknown>) : undefined,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  getRtOperation(operationId: string): RtOperationRecord | null {
    const row = this.db
      .prepare('SELECT * FROM rt_voice_operations WHERE operation_id = ?')
      .get(operationId) as Row | undefined;
    return row ? this.mapRtOperation(row) : null;
  }

  countRtOperations(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM rt_voice_operations').get() as Row | undefined;
    return Number(row?.cnt ?? 0);
  }

  commitRtOperationAtomic(input: {
    operationId: string;
    sessionId: string;
    profileId: string;
    principalEpoch: number;
    scope: string;
    generation: number;
    capabilityId: string;
    argsHash: string;
    status: RtOperationRecord['status'];
    result?: Record<string, unknown>;
  }): { record: RtOperationRecord; replayed: boolean; conflict: boolean } {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.db
        .prepare('SELECT * FROM rt_voice_operations WHERE operation_id = ?')
        .get(input.operationId) as Row | undefined;

      if (existing) {
        const mapped = this.mapRtOperation(existing);
        if (mapped.argsHash !== input.argsHash) {
          this.db.exec('COMMIT');
          return { record: mapped, replayed: false, conflict: true };
        }
        if ((mapped.status === 'pending' || mapped.status === 'unknown') && input.status !== mapped.status) {
          const now = new Date().toISOString();
          this.db
            .prepare(
              'UPDATE rt_voice_operations SET status = ?, result_json = ?, updated_at = ? WHERE operation_id = ?'
            )
            .run(
              input.status,
              input.result
                ? JSON.stringify(input.result)
                : existing.result_json
                  ? String(existing.result_json)
                  : null,
              now,
              input.operationId
            );
          const refreshed = this.db
            .prepare('SELECT * FROM rt_voice_operations WHERE operation_id = ?')
            .get(input.operationId) as Row;
          this.db.exec('COMMIT');
          return { record: this.mapRtOperation(refreshed), replayed: false, conflict: false };
        }
        this.db.exec('COMMIT');
        return { record: mapped, replayed: true, conflict: false };
      }

      const now = new Date().toISOString();
      this.db
        .prepare(
          `INSERT INTO rt_voice_operations
           (operation_id, session_id, profile_id, principal_epoch, scope, generation, capability_id, args_hash, status, result_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.operationId,
          input.sessionId,
          input.profileId,
          input.principalEpoch,
          input.scope,
          input.generation,
          input.capabilityId,
          input.argsHash,
          input.status,
          input.result ? JSON.stringify(input.result) : null,
          now,
          now
        );

      const inserted = this.db
        .prepare('SELECT * FROM rt_voice_operations WHERE operation_id = ?')
        .get(input.operationId) as Row;
      this.db.exec('COMMIT');
      return { record: this.mapRtOperation(inserted), replayed: false, conflict: false };
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  }

  appendRtTimeline(input: {
    sessionId: string;
    profileId: string;
    principalEpoch: number;
    privacyRev: number;
    scope: string;
    entryType: RtTimelineEntry['entryType'];
    summary: string;
    sourceEntityIds?: string[];
    snapshotRef?: string;
    maxEntries?: number;
  }): RtTimelineEntry {
    const id = uid('rtl');
    const now = new Date().toISOString();
    const entities = input.sourceEntityIds ?? [];
    const maxEntries = input.maxEntries ?? 200;

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO rt_voice_timeline
           (id, session_id, profile_id, principal_epoch, privacy_rev, scope, entry_type, summary, source_entity_ids, snapshot_ref, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          input.sessionId,
          input.profileId,
          input.principalEpoch,
          input.privacyRev,
          input.scope,
          input.entryType,
          input.summary,
          JSON.stringify(entities),
          input.snapshotRef ?? null,
          now
        );

      this.db
        .prepare(
          `DELETE FROM rt_voice_timeline
           WHERE id IN (
             SELECT id FROM rt_voice_timeline
             WHERE session_id = ? AND profile_id = ? AND principal_epoch = ? AND entry_type != 'version_anchor'
             ORDER BY created_at DESC
             LIMIT -1 OFFSET ?
           )`
        )
        .run(input.sessionId, input.profileId, input.principalEpoch, Math.max(10, maxEntries - 20));
      this.db.exec('COMMIT');
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      throw err;
    }

    return {
      id,
      sessionId: input.sessionId,
      profileId: input.profileId,
      principalEpoch: input.principalEpoch,
      privacyRev: input.privacyRev,
      scope: input.scope,
      entryType: input.entryType,
      summary: input.summary,
      sourceEntityIds: entities,
      snapshotRef: input.snapshotRef,
      createdAt: now,
    };
  }

  listRtTimeline(params: {
    sessionId?: string;
    profileId: string;
    principalEpoch: number;
    minPrivacyRev?: number;
    scope?: string;
    query?: string;
    limit?: number;
  }): RtTimelineEntry[] {
    const limit = Math.min(200, Math.max(1, params.limit ?? 30));
    const clauses = ['profile_id = ?', 'principal_epoch = ?'];
    const args: (string | number)[] = [params.profileId, params.principalEpoch];
    if (params.sessionId) {
      clauses.push('session_id = ?');
      args.push(params.sessionId);
    }
    if (params.minPrivacyRev !== undefined) {
      clauses.push('privacy_rev >= ?');
      args.push(params.minPrivacyRev);
    }
    if (params.scope) {
      clauses.push('scope = ?');
      args.push(params.scope);
    }
    const rows = this.db
      .prepare(`SELECT * FROM rt_voice_timeline WHERE ${clauses.join(' AND ')} ORDER BY created_at DESC LIMIT ?`)
      .all(...args, limit) as Row[];

    const q = params.query?.trim().toLowerCase();
    return rows
      .map((r) => ({
        id: String(r.id),
        sessionId: String(r.session_id),
        profileId: String(r.profile_id),
        principalEpoch: Number(r.principal_epoch),
        privacyRev: Number(r.privacy_rev),
        scope: String(r.scope),
        entryType: String(r.entry_type) as RtTimelineEntry['entryType'],
        summary: String(r.summary),
        sourceEntityIds: JSON.parse(String(r.source_entity_ids || '[]')) as string[],
        snapshotRef: r.snapshot_ref ? String(r.snapshot_ref) : undefined,
        createdAt: String(r.created_at),
      }))
      .filter((entry) => (!q ? true : entry.summary.toLowerCase().includes(q) || entry.scope.toLowerCase().includes(q)));
  }

  purgeRtTimeline(params: {
    profileId: string;
    sessionId?: string;
    belowPrivacyRev?: number;
    entityIds?: string[];
  }): number {
    if (params.entityIds && params.entityIds.length > 0) {
      const rows = this.db
        .prepare('SELECT id, source_entity_ids FROM rt_voice_timeline WHERE profile_id = ?')
        .all(params.profileId) as Row[];
      const targetSet = new Set(params.entityIds);
      const del = this.db.prepare('DELETE FROM rt_voice_timeline WHERE id = ?');
      let removed = 0;
      for (const r of rows) {
        const ids = JSON.parse(String(r.source_entity_ids || '[]')) as string[];
        if (ids.some((id) => targetSet.has(id))) {
          del.run(String(r.id));
          removed += 1;
        }
      }
      return removed;
    }

    if (params.sessionId) {
      const res = this.db
        .prepare('DELETE FROM rt_voice_timeline WHERE profile_id = ? AND session_id = ?')
        .run(params.profileId, params.sessionId);
      return Number(res.changes ?? 0);
    }

    if (params.belowPrivacyRev !== undefined) {
      const res = this.db
        .prepare('DELETE FROM rt_voice_timeline WHERE profile_id = ? AND privacy_rev < ?')
        .run(params.profileId, params.belowPrivacyRev);
      return Number(res.changes ?? 0);
    }

    const res = this.db.prepare('DELETE FROM rt_voice_timeline WHERE profile_id = ?').run(params.profileId);
    return Number(res.changes ?? 0);
  }
}
