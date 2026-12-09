import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from 'firebase-admin/auth';
import { initializeApp, getApps, cert } from 'firebase-admin/app';

// Initialize Firebase Admin with your exact credentials
function initFirebaseAdmin() {
  try {
    // Check if already initialized
    if (getApps().length > 0) {
      console.log('âœ… DB Admin already initialized');
      return;
    }

    console.log('ðŸ”„ Initializing DB Admin...');
    
    // Get credentials from environment variables
    const projectId = process.env.FIREBASE_PROJECT_ID;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n").replace(/"/g, "")?.replace(/\\n/g, '\n');

    console.log('ðŸ“‹ Project ID:', projectId);
    console.log('ðŸ“‹ Client Email:', clientEmail);
    console.log('ðŸ“‹ Private Key exists:', !!privateKey);
    console.log('ðŸ“‹ Private Key length:', privateKey?.length || 0);

    // Validate credentials
    if (!projectId || !clientEmail || !privateKey) {
      console.error('âŒ Missing DB Admin credentials');
      throw new Error('DB Admin credentials not found');
    }

    // Initialize DB Admin
    initializeApp({
      credential: cert({
        projectId: projectId,
        clientEmail: clientEmail,
        privateKey: privateKey,
      }),
    });

    console.log('âœ… DB Admin initialized successfully');
  } catch (error) {
    console.error('âŒ Failed to initialize DB Admin:', error);
    throw error;
  }
}

// Initialize on module load
try {
  initFirebaseAdmin();
} catch (error) {
  console.error('âŒ DB Admin initialization failed:', error);
}

export async function POST(request: NextRequest) {
  console.log('ðŸ“¥ API: Create/Update Driver Account');
  
  try {
    // Parse request body
    const body = await request.json();
    const { email, password, driverId, name, phone, vehicleType, numberPlate } = body;

    console.log('ðŸ“§ Email:', email);
    console.log('ðŸ”‘ Driver ID:', driverId);
    console.log('ðŸ‘¤ Name:', name);

    // Validate required fields
    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email and password are required' },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: 'Password must be at least 6 characters' },
        { status: 400 }
      );
    }

    // Get DB Auth instance
    const auth = getAuth();
    let uid: string;
    let created = false;

    try {
      // Try to get existing user by email
      console.log('ðŸ” Checking if user exists:', email);
      const userRecord = await auth.getUserByEmail(email);
      uid = userRecord.uid;
      console.log('âœ… User exists with UID:', uid);
      
      // Update password
      console.log('ðŸ”„ Updating password for user:', uid);
      await auth.updateUser(uid, {
        password: password,
        displayName: name || undefined,
      });
      console.log('âœ… Password updated successfully');

    } catch (error: any) {
      // User not found - create new
      if (error.code === 'auth/user-not-found') {
        console.log('ðŸ†• Creating new user:', email);
        const newUser = await auth.createUser({
          email: email,
          password: password,
          displayName: name || undefined,
        });
        uid = newUser.uid;
        created = true;
        console.log('âœ… New user created with UID:', uid);
      } else {
        console.error('âŒ DB Auth error:', error);
        throw error;
      }
    }

    // Return success response
    return NextResponse.json({
      success: true,
      message: created ? 'Driver account created successfully' : 'Password updated successfully',
      uid: uid,
      created: created,
      email: email
    });

  } catch (error: any) {
    console.error('âŒ API Error details:', error);
    
    // Return appropriate error response
    return NextResponse.json(
      { 
        error: error.message || 'Internal server error',
        code: error.code || 'unknown'
      },
      { status: 500 }
    );
  }
}
