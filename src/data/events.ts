export const phaseTemplate = {
  p1: { name: "Planning & Strategy", tasks: ["Budget approval", "Venue booking", "Date finalisation", "Team assignment", "Theme/Concept design"] },
  p2: { name: "Marketing & Launch", tasks: ["Luma/Event page launch", "Email announcement", "LinkedIn promotion", "Influencer outreach", "City lead briefing"] },
  p3: { name: "Execution Prep", tasks: ["Speaker booking", "Sponsor finalisation", "Logistics & Swag", "Catering booking", "Volunteer training"] },
  p4: { name: "Live Event", tasks: ["On-site registration", "Social media coverage", "Speaker management", "Demo/Hackathon judging", "Awards ceremony"] },
  p5: { name: "Post Event", tasks: ["Thank-you emails", "Lead export to CRM", "Expense settlement", "Feedback survey", "Event recap blog"] }
};

export const events = [
  { 
    id: 1, name: "Vibe Coding — Mumbai", city: "Mumbai", date: "May 18, 2025", attendees: 120, status: "Active", phase: "p1", budget: 60000, spent: 5000, tasks: { p1: 6, p2: 0, p3: 0, p4: 0, p5: 0 }, notes: "IIT Bombay Campus", drafts: 2, type: "Hackathon", owner: "Priya",
    detailedTasks: [
      { id: "t1", stage: 1, title: "Define event name and goals", source: "internal", owner: "Deepak", status: "Done" },
      { id: "t2", stage: 1, title: "Create Luma event page + registration link", source: "Luma", owner: "Deepak", status: "In progress" },
      { id: "t3", stage: 1, title: "Confirm speakers, volunteers, photos team", source: "internal", owner: "Deepak", status: "In progress" },
      { id: "t4", stage: 1, title: "Design banners, posters, digital creatives", source: "internal", owner: "Rakesh", status: "In progress" },
      { id: "t5", stage: 1, title: "Confirm venue / online platform", source: "internal", owner: "Deepak", status: "Done" },
      { id: "t6", stage: 1, title: "Prepare code / PPT / workflow content", source: "internal", owner: "Shubham", status: "To do" },
    ]
  },
  { 
    id: 2, name: "LLM Workshop — Chennai", city: "Chennai", date: "May 25, 2025", attendees: 85, status: "Active", phase: "p1", budget: 30000, spent: 2000, tasks: { p1: 10, p2: 0, p3: 0, p4: 0, p5: 0 }, notes: "IIT Madras Research Park", drafts: 3, type: "Workshop", owner: "Aarav",
    detailedTasks: [
      { id: "t21", stage: 1, title: "Draft curriculum", source: "internal", owner: "Aarav", status: "Done" },
      { id: "t22", stage: 1, title: "Book research park hall", source: "internal", owner: "Aarav", status: "Done" },
    ]
  },
  { 
    id: 3, name: "Developer Day — San Francisco", city: "San Francisco", date: "Jun 5, 2025", attendees: 150, status: "Active", phase: "p1", budget: 120000, spent: 10000, tasks: { p1: 6, p2: 0, p3: 0, p4: 0, p5: 0 }, notes: "Excelerate HQ", drafts: 1, type: "Meetup", owner: "Deepak",
    detailedTasks: []
  },
  { 
    id: 4, name: "AI Agents Hackathon — Bangalore", city: "Bangalore", date: "May 10, 2025", attendees: 250, status: "Active", phase: "p2", budget: 85000, spent: 15000, tasks: { p1: 100, p2: 13, p3: 0, p4: 0, p5: 0 }, notes: "IIT Bombay - Bangalore Chapter", drafts: 1, type: "Hackathon", owner: "Priya",
    detailedTasks: []
  },
  { 
    id: 5, name: "GenAI Community Meetup — HSR", city: "Bangalore", date: "May 6, 2025", attendees: 100, status: "Active", phase: "p3", budget: 20000, spent: 12000, tasks: { p1: 100, p2: 100, p3: 58, p4: 0, p5: 0 }, notes: "HSR Layout", drafts: 0, type: "Meetup", owner: "Priya",
    detailedTasks: []
  },
  { 
    id: 6, name: "Agent Security Buildathon", city: "Bangalore", date: "Apr 26, 2025", attendees: 180, status: "Active", phase: "p4", budget: 50000, spent: 45000, tasks: { p1: 100, p2: 100, p3: 100, p4: 71, p5: 0 }, notes: "PhonePe HQ", drafts: 0, type: "Hackathon", owner: "Deepak",
    detailedTasks: []
  }
];
