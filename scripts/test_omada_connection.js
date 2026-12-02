
const OMADA_URL = process.env.OMADA_CONTROLLER_URL;
const OMADA_OMADAC_ID = process.env.OMADA_OMADAC_ID;
const OMADA_CLIENT_ID = process.env.OMADA_CLIENT_ID;
const OMADA_CLIENT_SECRET = process.env.OMADA_CLIENT_SECRET;

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

async function testConnection() {
    console.log(`Testing Omada Connection to ${OMADA_URL}...`);
    console.log(`Using Omada ID: ${OMADA_OMADAC_ID}`);
    console.log(`Using Client ID: ${OMADA_CLIENT_ID}`);

    if (!OMADA_URL || !OMADA_CLIENT_ID || !OMADA_CLIENT_SECRET) {
        console.error("❌ Error: Missing environment variables in .env");
        return;
    }

    const tokenEndpoint = `${OMADA_URL}/openapi/authorize/token?grant_type=client_credentials`;

    try {
        const res = await fetch(tokenEndpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                omadacId: OMADA_OMADAC_ID,
                client_id: OMADA_CLIENT_ID,
                client_secret: OMADA_CLIENT_SECRET,
            }),
        });

        console.log(`HTTP Status: ${res.status} ${res.statusText}`);
        
        const data = await res.json();
        
        if (data.errorCode === 0 && data.result?.accessToken) {
            console.log("✅ Success! Access Token obtained.");
            console.log("Token:", data.result.accessToken);
            
            // Try to list sites as a secondary test (requires pagination)
            const sitesEndpoint = `${OMADA_URL}/openapi/v1/${OMADA_OMADAC_ID}/sites?page=1&pageSize=10`;
            console.log(`Fetching sites from: ${sitesEndpoint}`);
            
            const sitesRes = await fetch(sitesEndpoint, {
                headers: {
                    'Authorization': `AccessToken=${data.result.accessToken}`
                }
            });
            const sitesData = await sitesRes.json();
            console.log("Sites Response:", JSON.stringify(sitesData, null, 2));
            
            if (sitesData.errorCode === 0) {
                console.log("✅ Site data retrieved successfully.");
            } else {
                console.log("❌ Failed to retrieve sites:", sitesData.msg);
            }
            
        } else {
            console.log("❌ Failed:", JSON.stringify(data, null, 2));
        }
    } catch (error) {
        console.error("❌ Error connecting to Omada:", error.message);
    }
}

testConnection();
