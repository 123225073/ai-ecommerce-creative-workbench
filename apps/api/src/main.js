const isHealthCheck = process.argv.includes("--health");

if (isHealthCheck) {
  console.log("api skeleton ok");
} else {
  console.log("AI ecommerce workbench API skeleton. Use `npm --prefix apps/api run build` and `npm --prefix apps/api run start` for the S02 TypeScript API.");
}
