// pages/api/checklist/index.js
// ─────────────────────────────────────────────────────────
// GET  /api/checklist        → fetch today's checklist (create if missing)
// POST /api/checklist        → update a checklist item (check/uncheck)
// ─────────────────────────────────────────────────────────

import { supabase, getUser } from '../../../lib/supabaseClient'
import { generateDailyChecklist } from '../../../lib/ai'

export default async function handler(req, res) {
  const user = await getUser(req)
  if (!user) return res.status(401).json({ error: 'Unauthorized' })

  const today = new Date().toISOString().split('T')[0] // YYYY-MM-DD

  // ── GET: fetch or create today's checklist ────────────
  if (req.method === 'GET') {
    try {
      // Check if today's checklist already exists
      const { data: existing } = await supabase
        .from('daily_checklists')
        .select('*')
        .eq('user_id', user.id)
        .eq('checklist_date', today)
        .single()

      if (existing) {
        return res.status(200).json({ checklist: existing })
      }

      // Doesn't exist — generate a fresh one
      const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single()

      if (!profile) return res.status(404).json({ error: 'Profile not found' })

      // Determine if today is a training day from their workout plan
      const { data: plan } = await supabase
        .from('workout_plans')
        .select('plan_data')
        .eq('id', profile.active_workout_plan_id)
        .single()

      const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' }) // e.g. "Monday"
      let isTrainingDay = false

      if (plan?.plan_data?.weeks?.[0]?.days) {
        const todayPlan = plan.plan_data.weeks[0].days.find(d => d.day === todayName)
        isTrainingDay = todayPlan && !todayPlan.rest_day
      }

      // Generate checklist via AI
      const checklistData = await generateDailyChecklist(profile, isTrainingDay)

      // Save to DB
      const { data: created, error } = await supabase
        .from('daily_checklists')
        .insert({
          user_id: user.id,
          checklist_date: today,
          items: checklistData.items,
          completion_pct: 0,
        })
        .select()
        .single()

      if (error) throw new Error(error.message)

      return res.status(200).json({
        checklist: created,
        meta: {
          day_type: checklistData.day_type,
          daily_focus: checklistData.daily_focus,
          avoid_today: checklistData.avoid_today,
          readiness_check: checklistData.readiness_check,
        },
      })

    } catch (err) {
      console.error('[FORGE] checklist GET error:', err)
      return res.status(500).json({ error: err.message })
    }
  }

  // ── POST: toggle an item complete/incomplete ──────────
  if (req.method === 'POST') {
    const { checklist_id, item_id, completed } = req.body

    if (!checklist_id || !item_id || completed === undefined) {
      return res.status(400).json({ error: 'Missing checklist_id, item_id, or completed' })
    }

    try {
      // Fetch current checklist
      const { data: checklist, error: fetchErr } = await supabase
        .from('daily_checklists')
        .select('*')
        .eq('id', checklist_id)
        .eq('user_id', user.id) // security check — only own checklists
        .single()

      if (fetchErr || !checklist) return res.status(404).json({ error: 'Checklist not found' })

      // Update the specific item in the JSON array
      const updatedItems = checklist.items.map(item => {
        if (item.id === item_id) {
          return {
            ...item,
            completed,
            completed_at: completed ? new Date().toISOString() : null,
          }
        }
        return item
      })

      // Recalculate completion percentage
      const essentialItems = updatedItems.filter(i => i.priority === 'essential')
      const completedEssential = essentialItems.filter(i => i.completed).length
      const completionPct = essentialItems.length > 0
        ? Math.round((completedEssential / essentialItems.length) * 100)
        : Math.round((updatedItems.filter(i => i.completed).length / updatedItems.length) * 100)

      // Save updated items
      const { data: updated, error: updateErr } = await supabase
        .from('daily_checklists')
        .update({ items: updatedItems, completion_pct: completionPct })
        .eq('id', checklist_id)
        .select()
        .single()

      if (updateErr) throw new Error(updateErr.message)

      return res.status(200).json({ checklist: updated, completion_pct: completionPct })

    } catch (err) {
      console.error('[FORGE] checklist POST error:', err)
      return res.status(500).json({ error: err.message })
    }
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
