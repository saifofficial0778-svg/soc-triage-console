// Local investigations must never enable hosted LangChain tracing.
for (const key of ['LANGSMITH_TRACING','LANGSMITH_TRACING_V2','LANGCHAIN_TRACING_V2','LANGCHAIN_TRACING']) {
  delete process.env[key];
}
