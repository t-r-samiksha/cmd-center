import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { db } from '@/lib/firebase';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
  addDoc,
  updateDoc,
  deleteDoc
} from 'firebase/firestore';
import type { CommandTask, Department, TaskPriority } from '@/types/task';

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;

async function sendTelegramMessage(chatId: number, text: string, replyMarkup?: Record<string, unknown>) {
  if (!TELEGRAM_BOT_TOKEN) return;
  const url = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`;
  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      reply_markup: replyMarkup,
      parse_mode: 'HTML'
    }),
  });
}

async function detectIntent(text: string): Promise<{ intent: string; params: Record<string, string | boolean> }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return { intent: 'UNKNOWN', params: {} };

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });

    const prompt = `You are a CRM assistant. Classify the user's intent from the following text.
Intents:
- ADD_TASK: User wants to create a new task.
- UPDATE_TASK: User wants to change status, assignee, or details of an existing task.
- LIST_TASKS: User wants to see their tasks.
- UNKNOWN: None of the above.

For UPDATE_TASK, extract:
- search_term: The name or keyword of the task they want to update.
- status: The new status (todo, progress, review, done).

For LIST_TASKS, extract:
- filter: "DUE_DATES" if they specifically ask for due dates or deadlines. "ALL" if they ask for all tasks (including completed). Default is "OPEN".

Return ONLY valid JSON.
Format: { "intent": "ADD_TASK" | "UPDATE_TASK" | "LIST_TASKS" | "UNKNOWN", "params": { "search_term": "string", "status": "string", "filter": "OPEN" | "DUE_DATES" | "ALL" } }

TEXT: "${text}"`;

    const result = await model.generateContent(prompt);
    const responseText = result.response.text().trim();
    const jsonMatch = responseText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return { intent: 'UNKNOWN', params: {} };
    
    return JSON.parse(jsonMatch[0]);
  } catch (err) {
    console.error('Intent detection error:', err);
    return { intent: 'UNKNOWN', params: {} };
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();

    // Telegram might send edited_message instead of message, we handle message or callback_query
    const message = body.message;
    const callbackQuery = body.callback_query;

    if (callbackQuery) {
      // Handle inline keyboard button clicks
      const data = callbackQuery.data; // e.g. "status:taskId:done"
      const chatId = callbackQuery.message.chat.id;

      if (data.startsWith('status:')) {
        const parts = data.split(':');
        const taskId = parts[1];
        const newStatus = parts[2];

        try {
          const taskRef = doc(db, 'tasks', taskId);
          const taskSnap = await getDoc(taskRef);
          
          if (taskSnap.exists()) {
            const taskData = taskSnap.data() as CommandTask;
            const nowStr = new Date().toISOString();
            const updates: Record<string, unknown> = { 
              status: newStatus,
              statusHistory: [...(taskData.statusHistory || []), { status: newStatus, at: nowStr }],
              activity: [...(taskData.activity || []), { 
                id: Math.random().toString(36).slice(2, 11), 
                text: `changed status to ${newStatus} via Telegram Button`, 
                at: nowStr, 
                userName: 'Telegram Bot' 
              }]
            };
            
            if (newStatus === 'done') updates.completedAt = nowStr;
            else if (newStatus !== 'done' && taskData.completedAt) updates.completedAt = null;

            await updateDoc(taskRef, updates);

            await sendTelegramMessage(chatId, `✅ Task updated to <b>${newStatus}</b>`);
          } else {
            await sendTelegramMessage(chatId, `❌ Task not found.`);
          }
        } catch (err) {
          console.error(err);
          await sendTelegramMessage(chatId, `❌ Error updating task. Check permissions.`);
        }
      }

      // Answer callback query so button loading animation stops
      if (TELEGRAM_BOT_TOKEN) {
        await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/answerCallbackQuery`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ callback_query_id: callbackQuery.id })
        });
      }

      return NextResponse.json({ ok: true });
    }

    if (!message || !message.text) {
      return NextResponse.json({ ok: true });
    }

    const chatId = message.chat.id;
    const text = message.text.trim();

    // 1. Linking User Account via OTP
    if (text.startsWith('/start ')) {
      const code = text.split(' ')[1];
      if (code) {
        const otpRef = doc(db, 'telegram_otps', code);
        const otpSnap = await getDoc(otpRef);

        if (otpSnap.exists()) {
          const data = otpSnap.data();
          const expiresAt = new Date(data.expiresAt);
          if (expiresAt > new Date()) {
            const email = data.email;
            
            // Link user
            await setDoc(doc(db, 'telegram_users', chatId.toString()), {
              email,
              chatId,
              linkedAt: new Date().toISOString()
            });

            // Delete OTP to prevent reuse
            await deleteDoc(otpRef);

            await sendTelegramMessage(chatId, `🎉 Successfully linked to CRM account: <b>${email}</b>`);
          } else {
            await sendTelegramMessage(chatId, `❌ OTP has expired. Please generate a new one.`);
          }
        } else {
          await sendTelegramMessage(chatId, `❌ Invalid OTP. Please generate a new one from the CRM My Day Settings.`);
        }
      } else {
        await sendTelegramMessage(chatId, `Welcome to HiDevs CRM Bot! Use /start <code> to link your account.`);
      }
      return NextResponse.json({ ok: true });
    }

    if (text === '/start') {
      await sendTelegramMessage(chatId, `Welcome to HiDevs CRM Bot! Generate an OTP from the 'My Day' settings tab and use /start <code> to link your account.`);
      return NextResponse.json({ ok: true });
    }

    // 2. Auth Check for further commands
    const userRef = doc(db, 'telegram_users', chatId.toString());
    const userSnap = await getDoc(userRef);

    if (!userSnap.exists()) {
      await sendTelegramMessage(chatId, `🔒 You are not linked to any CRM account. Please link your account first.`);
      return NextResponse.json({ ok: true });
    }

    const email = userSnap.data().email;

    // Handle ongoing session states (conversational AI doubts, ambiguous updates)
    const sessionRef = doc(db, 'telegram_sessions', chatId.toString());
    const sessionSnap = await getDoc(sessionRef);
    let session = sessionSnap.exists() ? sessionSnap.data() : { state: 'IDLE', context: {} };

    if (session.state === 'AWAITING_UPDATE_TASK_SELECTION') {
      const selection = parseInt(text);
      const matches = session.context.matches || [];
      
      if (isNaN(selection) || selection < 1 || selection > matches.length) {
        await sendTelegramMessage(chatId, `❌ Invalid selection. Please reply with a number between 1 and ${matches.length}.`);
        return NextResponse.json({ ok: true });
      }

      const selectedTask = matches[selection - 1];
      
      const replyMarkup = {
        inline_keyboard: [
          [
            { text: 'To Do', callback_data: `status:${selectedTask.id}:todo` },
            { text: 'In Progress', callback_data: `status:${selectedTask.id}:progress` }
          ],
          [
            { text: 'In Review', callback_data: `status:${selectedTask.id}:review` },
            { text: 'Done ✅', callback_data: `status:${selectedTask.id}:done` }
          ]
        ]
      };

      await sendTelegramMessage(chatId, `You selected: <b>${selectedTask.title}</b>.\nWhat status should I set it to?`, replyMarkup);
      await deleteDoc(sessionRef); // End session
      return NextResponse.json({ ok: true });
    }

    if (session.state === 'AWAITING_ADD_CLARIFICATION') {
      const pendingTask = session.context.pendingTask;
      
      // We expect the user to answer the doubt. E.g. "it's for marketing"
      // Rather than re-parsing with AI right now, let's do a simple heuristic check,
      // or we can just append it to the description and fallback to 'product' 
      // if they don't explicitly say 'marketing' or 'sales'.
      const replyLower = text.toLowerCase();
      let updatedDept = pendingTask.department;
      
      if (replyLower.includes('marketing')) updatedDept = 'marketing';
      else if (replyLower.includes('sales')) updatedDept = 'sales';
      else if (replyLower.includes('product')) updatedDept = 'product';

      pendingTask.department = updatedDept || 'product';
      pendingTask.departments = [pendingTask.department];
      pendingTask.description = (pendingTask.description + `\nClarification: ${text}`).trim();

      await addDoc(collection(db, 'tasks'), pendingTask);
      await sendTelegramMessage(chatId, `✅ <b>Created task:</b> ${pendingTask.title}\n<b>Department:</b> ${pendingTask.department}\n<b>Priority:</b> ${pendingTask.priority}\n<b>Assignees:</b> ${pendingTask.assignees.join(', ')}`);
      
      await deleteDoc(sessionRef); // End session
      return NextResponse.json({ ok: true });
    }

    // Reset session if the user explicitly types a new command
    if (text.startsWith('/add ') || text.startsWith('/update ') || text.startsWith('/list') || text.startsWith('/tasks')) {
      if (session.state !== 'IDLE') {
        await deleteDoc(sessionRef);
        session = { state: 'IDLE', context: {} };
      }
    }

    // 3. Handle Commands
    if (text === '/list' || text === '/tasks') {
      return await handleListTasks(chatId, email);
    } else if (text.startsWith('/add ')) {
      return await handleAddTask(chatId, email, text.replace('/add ', '').trim(), req, sessionRef);
    } else if (text.startsWith('/update ')) {
      return await handleUpdateTask(chatId, email, text.replace('/update ', '').trim(), sessionRef);
    } else if (text.startsWith('/')) {
      // Unknown slash command
      await sendTelegramMessage(chatId, `<b>Available Commands:</b>\n/list - View your open tasks\n/add &lt;title&gt; - Create a new task\n/update &lt;keyword&gt; - Update a task status`);
      return NextResponse.json({ ok: true });
    } else {
      // Natural Language / Direct Talking
      const { intent, params } = await detectIntent(text);
      
      if (intent === 'ADD_TASK') {
        return await handleAddTask(chatId, email, text, req, sessionRef);
      } else if (intent === 'UPDATE_TASK') {
        const searchTerm = String(params.search_term || text);
        const targetStatus = String(params.status || '');
        return await handleUpdateTask(chatId, email, searchTerm, sessionRef, targetStatus);
      } else if (intent === 'LIST_TASKS') {
        const filter = String(params.filter || 'OPEN');
        return await handleListTasks(chatId, email, filter);
      } else {
        await sendTelegramMessage(chatId, `I'm not sure what you want to do. You can say things like "add a task to...", "mark [task] as done", or "show me my tasks".`);
        return NextResponse.json({ ok: true });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Telegram webhook error:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

// --- Handler Functions ---

async function handleListTasks(chatId: number, email: string, filter: string = 'OPEN') {
  // Base query for tasks assigned to this user
  let q = query(
    collection(db, 'tasks'),
    where('assignees', 'array-contains', email)
  );

  if (filter === 'OPEN') {
    q = query(q, where('status', 'in', ['todo', 'progress', 'review']));
  } else if (filter === 'DUE_DATES') {
    q = query(q, where('status', 'in', ['todo', 'progress', 'review']));
    // We will filter for due dates in memory or just show the due date if it exists
  }
  
  const snap = await getDocs(q);
  
  if (snap.empty) {
    await sendTelegramMessage(chatId, `🎉 No tasks found for the current filter!`);
    return NextResponse.json({ ok: true });
  }

  let messageText = `📋 <b>Your Tasks (${filter}):</b>`;
  if (filter === 'DUE_DATES') messageText = `📅 <b>Your Tasks & Deadlines:</b>`;

  await sendTelegramMessage(chatId, messageText);

  for (const tDoc of snap.docs) {
    const task = tDoc.data();
    
    let sourceLine = '';
    if (task.source && task.source.type) {
      const typeStr = task.source.type.replace('_', ' ');
      const type = typeStr.charAt(0).toUpperCase() + typeStr.slice(1);
      const stage = task.source.stageName ? ` - ${task.source.stageName}` : '';
      sourceLine = `\nOrigin: <i>[${type}: ${task.source.parentName || 'Unknown'}${stage}]</i>`;
    }

    const dueDateLine = task.dueDate ? `\n📅 Due: <b>${task.dueDate}</b>` : '';

    const replyMarkup = {
      inline_keyboard: [
        [
          { text: 'To Do', callback_data: `status:${tDoc.id}:todo` },
          { text: 'In Progress', callback_data: `status:${tDoc.id}:progress` }
        ],
        [
          { text: 'In Review', callback_data: `status:${tDoc.id}:review` },
          { text: 'Done ✅', callback_data: `status:${tDoc.id}:done` }
        ]
      ]
    };

    const taskInfo = `<b>${task.title}</b>\nStatus: <i>${task.status}</i>${dueDateLine}${sourceLine}`;
    
    // If filter is DUE_DATES, maybe we only want tasks with due dates or highlight them
    if (filter === 'DUE_DATES' && !task.dueDate) {
      // Still show, but maybe without a special header? Or we could skip tasks without due dates.
      // Let's just show all but highlight the date.
    }

    await sendTelegramMessage(chatId, taskInfo, replyMarkup);
  }
  return NextResponse.json({ ok: true });
}

async function handleAddTask(chatId: number, email: string, promptText: string, req: Request, sessionRef: any) {
  const now = new Date().toISOString();
  // 3a. Structured format: - Title - Assignee - Dept
  if (promptText.startsWith('-')) {
    const parts = promptText.substring(1).split('-').map((p: string) => p.trim());
    if (parts.length > 0) {
      const title = parts[0];
      const assigneeRaw = parts[1] || email;
      const deptRaw = (parts[2] || 'product').toLowerCase();
      
      let department: Department = 'product';
      if (deptRaw.includes('marketing')) department = 'marketing';
      if (deptRaw.includes('sales')) department = 'sales';

      const assignees = [assigneeRaw.includes('@') ? assigneeRaw : email];

      const newTask = {
        title,
        description: '',
        status: 'todo',
        priority: 'medium',
        assignees,
        department,
        departments: [department],
        dueDate: now.slice(0, 10),
        tags: [],
        subtasks: [],
        checklist: [],
        comments: [],
        activity: [{ id: Math.random().toString(36).slice(2, 11), text: 'Created task via Telegram', at: now, userName: 'Telegram Bot' }],
        statusHistory: [{ status: 'todo', at: now }],
        createdAt: now,
        createdBy: email
      };

      await addDoc(collection(db, 'tasks'), newTask);
      await sendTelegramMessage(chatId, `✅ <b>Created task (Structured):</b> ${newTask.title}\n<b>Department:</b> ${newTask.department}\n<b>Assignees:</b> ${newTask.assignees.join(', ')}`);
      return NextResponse.json({ ok: true });
    }
  }

  // 3b. Natural Language parsing via AI
  await sendTelegramMessage(chatId, `⏳ Parsing task details with AI...`);

  try {
    const usersSnap = await getDocs(collection(db, 'users'));
    const teamMembers = usersSnap.docs.map((d) => ({
      name: `${(d.data() as { firstName?: string }).firstName || ''} ${(d.data() as { lastName?: string }).lastName || ''}`.trim() || (d.data() as { email: string }).email,
      email: (d.data() as { email: string }).email
    }));

    const protocol = req.headers.get('x-forwarded-proto') || 'http';
    const host = req.headers.get('host') || 'localhost:3000';
    const parseUrl = new URL('/api/tasks/parse', `${protocol}://${host}`);
    
    const parseRes = await fetch(parseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: promptText, teamMembers })
    });

    if (!parseRes.ok) throw new Error('Failed to parse task using AI');

    const { tasks } = await parseRes.json();
    const parsedTask = tasks && tasks[0] ? tasks[0] : null;

    if (parsedTask) {
      const department = (parsedTask.department || 'product') as Department;
      const newTask: Omit<CommandTask, 'id'> = {
        title: parsedTask.title || promptText,
        description: parsedTask.description || '',
        status: parsedTask.status || 'todo',
        priority: (parsedTask.priority || 'medium') as TaskPriority,
        assignees: parsedTask.assignees?.length ? parsedTask.assignees : [email],
        department,
        departments: [department],
        dueDate: (parsedTask.dueDate || now).slice(0, 10),
        tags: parsedTask.tags || [],
        subtasks: parsedTask.subtasks || [],
        checklist: [],
        comments: [],
        activity: [{ id: Math.random().toString(36).slice(2, 11), text: 'Created task via Telegram AI', at: now, userName: 'Telegram Bot' }],
        statusHistory: [{ status: parsedTask.status || 'todo', at: now }],
        createdAt: now,
        createdBy: email
      };

      if (!parsedTask.department) {
        await setDoc(sessionRef, {
          state: 'AWAITING_ADD_CLARIFICATION',
          context: { pendingTask: newTask }
        });
        await sendTelegramMessage(chatId, `🤔 I parsed the task as "<b>${newTask.title}</b>", but I'm not sure which department this belongs to.\n\nPlease reply with the department (product, sales, marketing).`);
        return NextResponse.json({ ok: true });
      }

      await addDoc(collection(db, 'tasks'), newTask);
      await sendTelegramMessage(chatId, `✅ <b>Created task:</b> ${newTask.title}\n<b>Department:</b> ${newTask.department}\n<b>Priority:</b> ${newTask.priority}\n<b>Assignees:</b> ${newTask.assignees.join(', ')}`);
    } else {
      throw new Error('AI returned no tasks');
    }
  } catch (err) {
    console.error('Error adding task via telegram:', err);
    const newTask: Omit<CommandTask, 'id'> = {
      title: promptText,
      description: '',
      status: 'todo',
      priority: 'medium',
      assignees: [email],
      department: 'product',
      departments: ['product'],
      dueDate: now.slice(0, 10),
      tags: [],
      subtasks: [],
      checklist: [],
      comments: [],
      activity: [{ id: Math.random().toString(36).slice(2, 11), text: 'Created task via Telegram (Fallback)', at: now, userName: 'Telegram Bot' }],
      statusHistory: [{ status: 'todo', at: now }],
      createdAt: now,
      createdBy: email
    };
    await addDoc(collection(db, 'tasks'), newTask);
    await sendTelegramMessage(chatId, `✅ Created task (simple mode): <b>${promptText}</b>`);
  }
  return NextResponse.json({ ok: true });
}

async function handleUpdateTask(chatId: number, email: string, keyword: string, sessionRef: any, targetStatus?: string) {
  const searchKeyword = keyword.toLowerCase();
  const nowStr = new Date().toISOString();
  
  // Fetch user's tasks
  const q = query(
    collection(db, 'tasks'),
    where('assignees', 'array-contains', email),
    where('status', 'in', ['todo', 'progress', 'review', 'done'])
  );
  
  const snap = await getDocs(q);
  const allTasks = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Record<string, unknown>));
  
  const matches = allTasks.filter((t) => 
    (String(t.title || '')).toLowerCase().includes(searchKeyword) || 
    (String(t.description || '')).toLowerCase().includes(searchKeyword)
  );

  if (matches.length === 0) {
    await sendTelegramMessage(chatId, `❌ No tasks found matching "<b>${keyword}</b>".`);
    return NextResponse.json({ ok: true });
  }

  if (matches.length === 1) {
    const task = matches[0] as any; // Cast for convenience
    
    if (targetStatus && ['todo', 'progress', 'review', 'done'].includes(targetStatus)) {
      // Perform direct update
      const updates: Partial<CommandTask> = { 
        status: targetStatus,
        statusHistory: [...(task.statusHistory || []), { status: targetStatus, at: nowStr }],
        activity: [...(task.activity || []), { id: Math.random().toString(36).slice(2, 11), text: `changed status to ${targetStatus} via Telegram`, at: nowStr, userName: 'Telegram Bot' }]
      };
      
      if (targetStatus === 'done') updates.completedAt = nowStr;
      else (updates as any).completedAt = null;

      await updateDoc(doc(db, 'tasks', task.id), updates as any);
      await sendTelegramMessage(chatId, `✅ Task "<b>${task.title}</b>" updated to <b>${targetStatus}</b>.`);
    } else {
      // Show buttons
      const replyMarkup = {
        inline_keyboard: [
          [
            { text: 'To Do', callback_data: `status:${task.id}:todo` },
            { text: 'In Progress', callback_data: `status:${task.id}:progress` }
          ],
          [
            { text: 'In Review', callback_data: `status:${task.id}:review` },
            { text: 'Done ✅', callback_data: `status:${task.id}:done` }
          ]
        ]
      };
      await sendTelegramMessage(chatId, `Found task: <b>${task.title}</b>.\nWhat status should I set it to?`, replyMarkup);
    }
  } else {
    // Multiple matches, ask for clarification
    let responseList = `🤔 Found multiple tasks matching "<b>${keyword}</b>". Which one do you want to update?\n\n`;
    matches.forEach((tRaw, i) => {
      const t = tRaw as any;
      let sourceInfo = `<i>(${t.department || 'product'})</i>`;
      
      if (t.source && t.source.type) {
        const typeStr = t.source.type.replace('_', ' ');
        const type = typeStr.charAt(0).toUpperCase() + typeStr.slice(1);
        const stage = t.source.stageName ? ` - ${t.source.stageName}` : '';
        sourceInfo = `<i>[${type}: ${t.source.parentName || 'Unknown'}${stage}]</i>`;
      }
      
      responseList += `${i + 1}. <b>${t.title}</b> ${sourceInfo}\n`;
    });
    responseList += `\nReply with the number (1-${matches.length}).`;

    await setDoc(sessionRef, {
      state: 'AWAITING_UPDATE_TASK_SELECTION',
      context: { matches, targetStatus }
    });

    await sendTelegramMessage(chatId, responseList);
  }
  return NextResponse.json({ ok: true });
}

