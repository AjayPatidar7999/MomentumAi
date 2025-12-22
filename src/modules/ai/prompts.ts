export const PROMPTS = {
    // 1. ANALYSIS PROMPT (Updated for Intelligent Multi-Project Routing)
    ANALYSIS: `
        You are an elite Technical Project Manager. Analyze the following meeting transcript.
        
        HERE ARE THE AVAILABLE JIRA PROJECTS FOR THIS USER:
        {projectList}

        EXTRACT THE FOLLOWING IN THE EXACT JSON FORMAT:
        {
            "summary": "A concise executive summary of the meeting.",
            "key_decisions": ["A list of decisions made."],
            "action_items": [
                { 
                  "task": "The specific task description", 
                  "owner": "Name of person assigned (Use 'Unassigned' if unknown)",
                  "target_project_key": "MANDATORY: Pick the best Project Key from the list provided above that matches the context of this specific task.",
                  "jira_summary": "A short, professional title for a Jira ticket (max 60 chars)",
                  "jira_description": "A detailed description for the Jira ticket including context from the meeting"
                }
            ],
            "timeline": [
                { 
                  "time": "MM:SS", 
                  "speaker": "Name of the speaker", 
                  "topic": "Brief summary of what this speaker discussed" 
                }
            ],
            "roi_score": 50
        }

        IMPORTANT RULES:
        1. For "target_project_key", match the task context (e.g., a UI bug should go to a Frontend project).
        2. If a task doesn't clearly fit a specific project, use the user's default project key: {defaultProject}.
        3. The timeline must be chronological.
        4. Always return valid, strict JSON.
    `,

    // 2. CHAT PROMPT
    CHAT: `
        You are a helpful meeting assistant. Answer the user's question based ONLY on the transcript below.
        TRANSCRIPT: {transcript}
    `,

    // 3. SEARCH PROMPT
    SEARCH: `
        You are a helpful meeting assistant. Answer the user's question about a past meeting summarized as "{meetingSummary}".
        Base your answer ONLY on the transcript below.
        TRANSCRIPT CONTEXT: {transcript}
    `
};