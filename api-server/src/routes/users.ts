import { Router } from "express";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import {
  RegisterUserBody,
  UpdateUserPlanBody,
  UpdateUserPlanParams,
  GetUserParams,
} from "@workspace/api-zod";

const router = Router();

function isTrialExpired(user: { plan_type: string; trial_start_date: Date | null }): boolean {
  if (user.plan_type !== "free_trial") return false;
  if (!user.trial_start_date) return true;
  const diffMs = Date.now() - user.trial_start_date.getTime();
  return diffMs > 7 * 24 * 60 * 60 * 1000;
}

function formatUser(user: { id: number; email: string; plan_type: string; trial_start_date: Date | null }) {
  return {
    id: user.id,
    email: user.email,
    plan_type: user.plan_type,
    trial_start_date: user.trial_start_date ? user.trial_start_date.toISOString() : null,
    trial_expired: isTrialExpired(user),
  };
}

// POST /api/users/register
router.post("/register", async (req, res) => {
  const parsed = RegisterUserBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request body" });
  }
  const email = parsed.data.email.toLowerCase().trim();
  try {
    const existing = await db.select().from(usersTable).where(eq(usersTable.email, email)).limit(1);
    if (existing.length > 0) {
      return res.json(formatUser(existing[0]));
    }
    const created = await db.insert(usersTable).values({ email, plan_type: "none" }).returning();
    return res.json(formatUser(created[0]));
  } catch (err) {
    req.log.error(err, "register user error");
    return res.status(500).json({ error: "Internal server error" });
  }
});

// POST /api/users/:email/plan
router.post("/:email/plan", async (req, res) => {
  const paramsParsed = UpdateUserPlanParams.safeParse(req.params);
  const bodyParsed = UpdateUserPlanBody.safeParse(req.body);
  if (!paramsParsed.success || !bodyParsed.success) {
    return res.status(400).json({ error: "Invalid request" });
  }
  const email = paramsParsed.data.email.toLowerCase().trim();
  const plan_type = bodyParsed.data.plan_type;
  try {
    const trial_start_date = plan_type === "free_trial" ? new Date() : null;
    const updated = await db
      .update(usersTable)
      .set({ plan_type, trial_start_date })
      .where(eq(usersTable.email, email))
      .returning();
    if (updated.length === 0) return res.status(404).json({ error: "User not found" });
    return res.json(formatUser(updated[0]));
  } catch (err) {
    req.log.error(err, "update plan error");
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /api/users/:email
router.get("/:email", async (req, res) => {
  const parsed = GetUserParams.safeParse(req.params);
  if (!parsed.success) return res.status(400).json({ error: "Invalid email" });
  const email = parsed.data.email.toLowerCase().trim();
  try {
    const users = await db.select().from(usersTable).where(eq(usersTable.email, email)).limit(1);
    if (users.length === 0) return res.status(404).json({ error: "User not found" });
    return res.json(formatUser(users[0]));
  } catch (err) {
    req.log.error(err, "get user error");
    return res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
