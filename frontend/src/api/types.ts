/** Datenformate der Planova-API (siehe backend/app/schemas). */

export type Priority = 'high' | 'mid' | 'low'
export type TaskView = 'all' | 'today' | 'week' | 'overdue'
export type TaskStatus = 'open' | 'done' | 'all'

export interface CourseRef {
  id: string
  name: string
  short_name: string | null
  color: string
}

export interface Course extends CourseRef {
  semester: string | null
  ects: string | null
  status: 'active' | 'completed' | 'archived'
}

export interface Subtask {
  id: string
  title: string
  done: boolean
  position: number
}

export interface Task {
  id: string
  title: string
  description: string | null
  due_at: string | null
  due_all_day: boolean
  priority: Priority
  course_id: string | null
  course: CourseRef | null
  topic_id: string | null
  effort_minutes: number | null
  tracked_minutes: number
  recurrence_rule: string | null
  remind_minutes_before: number | null
  done: boolean
  done_at: string | null
  position: number
  created_at: string
  updated_at: string
  subtasks: Subtask[]
  subtasks_done: number
  subtasks_total: number
}

export interface TaskCounts {
  all: number
  today: number
  week: number
  overdue: number
  high: number
}

export interface TaskInput {
  title: string
  description: string | null
  due_at: string | null
  due_all_day: boolean
  priority: Priority
  course_id: string | null
  effort_minutes: number | null
  recurrence_rule: string | null
  remind_minutes_before: number | null
  subtasks?: string[]
}

export interface TaskFilters {
  view: TaskView
  status?: TaskStatus
  priority?: Priority[]
  course_id?: string | null
  q?: string
}

export interface Profile {
  id: string
  display_name: string | null
  study_program: string | null
  semester_no: number | null
  theme: 'light' | 'dark' | 'auto'
  timezone: string
}
