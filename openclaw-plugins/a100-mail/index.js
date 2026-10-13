const parameters = {
  type: 'object', additionalProperties: false, required: ['action'],
  properties: {
    action: {type:'string', enum:['accounts','unread','search','message','draft','send_confirmed','capabilities']},
    accountId: {type:'string', maxLength:128}, query: {type:'string', maxLength:256},
    mailbox: {type:'string', enum:['inbox','sent']},
    messageId: {type:'string', maxLength:128}, to: {type:'array', maxItems:20, items:{type:'string',maxLength:320}},
    subject: {type:'string', maxLength:512}, body: {type:'string', maxLength:1048576},
    confirmationToken: {type:'string', maxLength:128}
  }
};

export default {
  id: 'a100-mail', name: 'A100 Mail Adapter',
  register(api) {
    api.registerTool({
      name: 'a100_mail', label: 'A100 Mail', parameters,
      description: 'Use registered mail accounts. Read/search mail, create a draft, and send only after explicit user confirmation. Never request passwords in chat. For inbox search, omit mailbox or use mailbox "inbox". For sent-mail search, call search with mailbox "sent" and query "ALL". When reading a message returned from sent mail, call message with mailbox "sent".',
      async execute(_toolCallId, params) {
        const base = process.env.STA100_MAIL_TOOL_URL || 'http://127.0.0.1:18080/api/v1/mail-agent/tool';
        const headers = {'content-type':'application/json'};
        if (process.env.STA100_MAIL_TOOL_TOKEN) headers['x-a100-mail-tool'] = process.env.STA100_MAIL_TOOL_TOKEN;
        const controller = new AbortController(); const timer = setTimeout(()=>controller.abort(), 30000);
        try {
          const response = await fetch(base,{method:'POST',headers,body:JSON.stringify(params),signal:controller.signal});
          const data = await response.json().catch(()=>({error:{message:`HTTP ${response.status}`}}));
          if (!response.ok) throw new Error(data?.error?.message || `Mail adapter HTTP ${response.status}`);
          return {content:[{type:'text',text:JSON.stringify(data)}],details:data};
        } finally { clearTimeout(timer); }
      }
    });
  }
};
