const https = require('https');
const fs = require('fs');

function fetchLuma(path, apiKey) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'public-api.luma.com',
      port: 443,
      path: path,
      method: 'GET',
      headers: {
        'x-luma-api-key': apiKey,
        'Accept': 'application/json'
      }
    };
    const req = https.request(options, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ status: res.statusCode, data }));
    });
    req.on('error', reject);
    req.end();
  });
}

(async () => {
  const envFile = fs.readFileSync('.env', 'utf-8');
  let apiKey = '';
  for (const line of envFile.split('\n')) {
    if (line.startsWith('LUMA_API_KEY=')) {
      apiKey = line.split('=')[1].trim();
      break;
    }
  }
  
  const result = await fetchLuma('/v1/calendar/list-events', apiKey);
  const data = JSON.parse(result.data);
  
  for (const ev of data.entries) {
    const guestsRes = await fetchLuma('/v1/event/get-guests?event_id=' + ev.id + '&pagination_limit=100', apiKey);
    const guestsData = JSON.parse(guestsRes.data);
    const guests = guestsData.entries || [];
    
    const hasWaitlist = guests.some(g => String(g.approval_status).toLowerCase() === 'waitlisted');
    if (hasWaitlist) {
      console.log(`\nFound Waitlist in Event: ${ev.name} (${ev.id})`);
      const approvalStatusCounts = {};
      for (const g of guests) {
        approvalStatusCounts[g.approval_status] = (approvalStatusCounts[g.approval_status] || 0) + 1;
      }
      console.log("approval_status counts:", approvalStatusCounts);
    }
  }
})();
