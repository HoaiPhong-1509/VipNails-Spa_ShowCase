export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function fetchApi<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const isServer = typeof window === 'undefined';
  const basePath = isServer ? (process.env.API_URL || 'http://localhost:3001') : '';
  const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = path.startsWith('http') ? path : `${basePath}${path}`;
  
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
    credentials: 'same-origin',
  });

  let data;
  try {
    data = await response.json();
  } catch {
  }

  if (!response.ok) {
    let errorMessage = data?.message || data?.error || response.statusText;
    
    // User-friendly error mapping
    if (typeof errorMessage === 'string') {
      if (errorMessage.includes('Cannot GET') || errorMessage.includes('Cannot POST') || response.status === 404) {
        errorMessage = 'This feature is currently unavailable or data was not found (404). Please try again later.';
      } else if (response.status === 401 || response.status === 403) {
        errorMessage = 'You do not have permission to perform this action. Please log in again.';
      } else if (response.status === 429) {
        errorMessage = 'Too many requests. Please wait a moment and try again.';
      } else if (errorMessage.includes('Prisma') || response.status >= 500) {
        errorMessage = 'A server error occurred. We are working on it, please try again later.';
      } else if (Array.isArray(data?.message)) {
        // Handle NestJS validation array errors
        errorMessage = 'Invalid data: ' + data.message.join(', ');
      }
    } else if (Array.isArray(errorMessage)) {
      errorMessage = 'Invalid input: ' + errorMessage.join(', ');
    } else if (!errorMessage) {
      errorMessage = 'Network connection error or server did not respond.';
    }

    throw new ApiError(response.status, errorMessage);
  }

  return data as T;
}
