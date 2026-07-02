const endpoint = process.env.API_HEALTH_URL || "http://127.0.0.1:3100/api/v1/health";

fetch(endpoint)
  .then(async (response) => {
    const body = await response.text();
    if (!response.ok) {
      throw new Error(`${response.status} ${body}`);
    }
    console.log(body);
  })
  .catch((error) => {
    console.error(`API health check failed: ${error.message}`);
    process.exit(1);
  });
