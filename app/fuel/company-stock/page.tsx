'use client';

import { useState, useEffect } from 'react';
import { db, auth } from '../../../lib/firebase';
import { doc, getDoc, enableIndexedDbPersistence } from 'firebase/firestore';
import Link from 'next/link';
import toast from 'react-hot-toast';

export default function CompanyFuelStock() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fuelStock, setFuelStock] = useState({
    Petrol: 0,
    Diesel: 0,
    Kerosene: 0,
    'V-Power': 0
  });
  const [lastUpdated, setLastUpdated] = useState(null);
  const [totalCapacity, setTotalCapacity] = useState(400000); // 100,000 per tank
  const [userBackground, setUserBackground] = useState('white');

  // Offline state
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [dataSource, setDataSource] = useState('cached');
  const [isFirestoreReady, setIsFirestoreReady] = useState(false);

  // ============================================================
  // ENABLE FIRESTORE OFFLINE PERSISTENCE
  // ============================================================

  useEffect(() => {
    const enablePersistence = async () => {
      try {
        await enableIndexedDbPersistence(db);
        console.log('Firestore persistence enabled for Company Fuel Stock');
        setIsFirestoreReady(true);
      } catch (err) {
        if ((err as any).code === 'failed-precondition') {
          console.warn('Persistence failed: Multiple tabs open');
          setIsFirestoreReady(true);
        } else if ((err as any).code === 'unimplemented') {
          console.warn('Persistence not supported by browser');
          setIsFirestoreReady(true);
        } else {
          console.error('Persistence error:', err);
          setIsFirestoreReady(true);
        }
      }
    };
    enablePersistence();
  }, []);

  // ============================================================
  // NETWORK STATUS DETECTION
  // ============================================================

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      toast.success('Back online - you can refresh to get latest data');
    };
    
    const handleOffline = () => {
      setIsOnline(false);
      (toast as any).warning('You are offline - showing cached data');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // ============================================================
  // HELPER FUNCTIONS FOR LOCAL STORAGE
  // ============================================================

  const saveToLocalStorage = (key: string, data: any) => {
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch (e) {
      console.error('Error saving to localStorage:', e);
    }
  };

  const loadFromLocalStorage = (key: string) => {
    try {
      const data = localStorage.getItem(key);
      return data ? JSON.parse(data) : null;
    } catch (e) {
      console.error('Error loading from localStorage:', e);
      return null;
    }
  };

  // Fetch user background
  useEffect(() => {
    const fetchUserBackground = async () => {
      const currentUser = auth.currentUser;
      if (!currentUser) return;

      try {
        const userDoc = await getDoc(doc(db, 'users', currentUser.uid));
        if (userDoc.exists()) {
          const data = userDoc.data();
          if (data.background) {
            setUserBackground(data.background);
          }
        }
      } catch (error) {
        console.error('Error fetching user background:', error);
      }
    };

    fetchUserBackground();
  }, []);

  // ============================================================
  // FETCH FUEL STOCK MANUALLY (NOT REAL-TIME)
  // ============================================================

  const fetchFuelStock = async (showLoading = true) => {
    if (showLoading) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }

    try {
      // Load cached data immediately
      const cachedStock = loadFromLocalStorage('cachedFuelStockMainTank');
      const cachedTimestamp = loadFromLocalStorage('cachedFuelStockMainTankTimestamp');

      if (cachedStock) {
        setFuelStock(cachedStock);
        setDataSource('cached');
        
        if (cachedTimestamp) {
          setLastUpdated(cachedTimestamp);
        }

        if (showLoading) {
          setLoading(false);
        } else {
          setRefreshing(false);
        }
      }

      // Try to fetch fresh data from Firestore
      if (isOnline && isFirestoreReady) {
        const docRef = doc(db, 'company', 'fuelStock');
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
          const data = docSnap.data();
          const stock = data.stock || { Petrol: 0, Diesel: 0, Kerosene: 0, 'V-Power': 0 };
          const updated = data.lastUpdated || new Date().toISOString();
          
          setFuelStock(stock);
          setLastUpdated(updated);
          setDataSource('live');
          setLoading(false);

          // Save to localStorage
          saveToLocalStorage('cachedFuelStockMainTank', stock);
          saveToLocalStorage('cachedFuelStockMainTankTimestamp', updated);

          if (!showLoading) {
            toast.success(`âœ… Data refreshed! Fuel stock updated`);
          }
        } else {
          if (!showLoading) {
            (toast as any).warning('No fuel stock data found');
          }
          setLoading(false);
        }
      } else {
        // Offline - use cached data only
        if (!showLoading) {
          (toast as any).warning('You are offline - showing cached data');
        }
        setLoading(false);
      }
    } catch (error) {
      console.error('Error fetching fuel stock:', error);
      
      // Fallback to cached data
      const cachedStock = loadFromLocalStorage('cachedFuelStockMainTank');
      if (cachedStock) {
        setFuelStock(cachedStock);
        setDataSource('cached');
        (toast as any).warning('Showing cached data');
      } else {
        toast.error('Failed to load fuel stock data');
      }
      setLoading(false);
    } finally {
      if (showLoading) {
        setLoading(false);
      } else {
        setRefreshing(false);
      }
    }
  };

  // ============================================================
  // INITIAL LOAD
  // ============================================================

  useEffect(() => {
    if (!isFirestoreReady) return;
    fetchFuelStock(true);
  }, [isFirestoreReady]);

  // Get background class based on user preference
  const getBackgroundClass = () => {
    switch (userBackground) {
      case 'dark':
        return 'bg-gray-900 text-white min-h-screen';
      case 'skyblue':
        return 'bg-gradient-to-br from-blue-100 to-blue-300 min-h-screen';
      case 'gray':
        return 'bg-gray-200 min-h-screen';
      default:
        return 'bg-gray-100 min-h-screen';
    }
  };

  // Get card class based on user preference
  const getCardClass = () => {
    switch (userBackground) {
      case 'dark':
        return 'bg-gray-800/95 border-gray-700 text-white';
      case 'skyblue':
        return 'bg-white/90 backdrop-blur-sm shadow-lg';
      case 'gray':
        return 'bg-white shadow-lg';
      default:
        return 'bg-white shadow-lg';
    }
  };

  // Calculate total combined fuel
  const calculateTotal = () => {
    return Object.values(fuelStock).reduce((sum, val) => sum + val, 0);
  };

  const calculatePercentage = (type: any) => {
    const amount = (fuelStock as any)[type] || 0;
    const capacity = 100000; // Each tank has 100,000L capacity
    return Math.min((amount / capacity) * 100, 100);
  };

  const getStatus = (type: any) => {
    const percentage = calculatePercentage(type);
    if (percentage >= 100) return { label: 'FULL', color: 'text-red-600', bg: 'bg-red-100' };
    if (percentage >= 80) return { label: 'Full', color: 'text-green-600', bg: 'bg-green-100' };
    if (percentage >= 50) return { label: 'Moderate', color: 'text-yellow-600', bg: 'bg-yellow-100' };
    if (percentage >= 20) return { label: 'Low', color: 'text-orange-600', bg: 'bg-orange-100' };
    return { label: 'Critical', color: 'text-red-600', bg: 'bg-red-100' };
  };

  const total = calculateTotal();
  const overallPercentage = Math.min((total / totalCapacity) * 100, 100);

  if (loading) {
    return (
      <div className={`flex items-center justify-center min-h-[60vh] ${getBackgroundClass()}`}>
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-500"></div>
      </div>
    );
  }

  return (
    <div className={`p-4 md:p-6 transition-colors duration-300 ${getBackgroundClass()}`}>
      <div className="w-full max-w-full mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className={`text-3xl font-bold ${userBackground === 'dark' ? 'text-white' : 'text-gray-900'}`}> Main Tank Stock</h1>
            <p className={`text-base flex items-center gap-3 ${userBackground === 'dark' ? 'text-gray-400' : 'text-gray-500'}`}>
              Fuel stock levels from main tanks

              {/* Online/Offline Status Badge */}
              {!isOnline && (
                <span className="inline-flex items-center gap-1.5 px-3 py-0.5 bg-red-100 text-red-700 rounded-full text-xs font-medium">
                  <span className="w-1.5 h-1.5 bg-red-500 rounded-full animate-pulse"></span>
                  Offline
                </span>
              )}
              {isOnline && dataSource === 'cached' && (
                <span className="inline-flex items-center gap-1.5 px-3 py-0.5 bg-yellow-100 text-yellow-700 rounded-full text-xs font-medium">
                  <span className="w-1.5 h-1.5 bg-yellow-500 rounded-full"></span>
                  Cached
                </span>
              )}
              {isOnline && dataSource === 'live' && (
                <span className="inline-flex items-center gap-1.5 px-3 py-0.5 bg-green-100 text-green-700 rounded-full text-xs font-medium">
                  <span className="w-1.5 h-1.5 bg-green-500 rounded-full"></span>
                  Live
                </span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {/* Refresh Button */}
            <button
              onClick={() => fetchFuelStock(false)}
              disabled={refreshing}
              className={`px-4 py-2 text-base font-medium rounded-lg transition flex items-center gap-1 ${
                refreshing
                  ? 'bg-gray-400 cursor-not-allowed'
                  : isOnline
                  ? 'bg-blue-500 text-white hover:bg-blue-600'
                  : 'bg-yellow-500 text-white hover:bg-yellow-600'
              }`}
            >
              {refreshing ? (
                <>
                  <span className="animate-spin">âŸ³</span> Updating...
                </>
              ) : (
                <>
                  âŸ³ {isOnline ? 'Refresh' : 'Reload Cache'}
                </>
              )}
            </button>
            <Link href="/fuel" className={`text-base ${userBackground === 'dark' ? 'text-gray-400 hover:text-gray-200' : 'text-gray-500 hover:text-gray-700'} flex items-center space-x-1`}>
              <span>â†</span>
              <span>Back to Fuel</span>
            </Link>
          </div>
        </div>

        {/* Overall Stock Status */}
        <div className={`rounded-xl shadow-lg p-6 border ${userBackground === 'dark' ? 'bg-blue-800' : 'bg-gradient-to-br from-blue-800 to-cyan-900 border-blue-200'} hover:shadow-xl transition-all duration-300 w-full`}>
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h2 className={`text-xl font-semibold ${userBackground === 'dark' ? 'text-white' : 'text-red-600'}`}> Total Fuel Stock</h2>
              <p className={`text-base ${userBackground === 'dark' ? 'text-gray-900' : 'text-gray-900'}`}>Total Capacity: {totalCapacity.toLocaleString()} Liters</p>
            </div>
            <div className="flex flex-wrap items-center space-x-4">
              <span className={`text-4xl font-bold ${userBackground === 'dark' ? 'text-blue-300' : 'text-blue-400'}`}>
                {total.toFixed(1)}L
              </span>
              <span className={`text-base ${userBackground === 'dark' ? 'text-gray-400' : 'text-red-600'}`}>
                / {totalCapacity.toLocaleString()}L
              </span>
              <span className={`px-4 py-1.5 rounded-full text-base font-semibold ${
                overallPercentage >= 100 ? 'bg-red-500 text-white' :
                overallPercentage >= 80 ? 'bg-green-500 text-white' :
                overallPercentage >= 50 ? 'bg-yellow-500 text-white' :
                overallPercentage >= 20 ? 'bg-orange-500 text-white' :
                'bg-red-500 text-white'
              }`}>
                {overallPercentage >= 100 ? 'ðŸ”´ FULL' : `${overallPercentage.toFixed(1)}%`}
              </span>
            </div>
          </div>
          
          <div className="mt-4">
            <div className={`w-full rounded-full h-5 overflow-hidden ${userBackground === 'dark' ? 'bg-gray-700/50' : 'bg-gray-100'}`}>
              <div 
                className={`h-full transition-all duration-1000 ${
                  overallPercentage >= 100 ? 'bg-gradient-to-r from-red-500 to-red-600' :
                  overallPercentage >= 80 ? 'bg-gradient-to-r from-emerald-500 to-green-500' :
                  overallPercentage >= 50 ? 'bg-gradient-to-r from-yellow-400 to-yellow-500' :
                  overallPercentage >= 20 ? 'bg-gradient-to-r from-orange-400 to-orange-500' :
                  'bg-gradient-to-r from-red-500 to-red-600'
                }`}
                style={{ width: `${Math.min(overallPercentage, 100)}%` }}
              />
            </div>
          </div>
          
          {lastUpdated && (
            <p className={`text-sm ${userBackground === 'dark' ? 'text-gray-400' : 'text-gray-800'} mt-3`}>
              ðŸ• Last updated: {new Date(lastUpdated).toLocaleString()}
              {!isOnline && <span className="ml-2 text-yellow-500">âš ï¸ Offline mode</span>}
            </p>
          )}
        </div>

        {/* Fuel Stock Table - View Only */}
        <div className={`rounded-xl shadow-sm border ${userBackground === 'dark' ? 'border-gray-700' : 'border-gray-100'} ${getCardClass()} w-full`}>
          <div className={`p-4 border-b ${userBackground === 'dark' ? 'border-gray-700 bg-gray-800/50' : 'border-gray-200 bg-gray-50'} flex flex-wrap items-center justify-between gap-4`}>
            <div className="flex flex-wrap items-center justify-between gap-4 w-full">
              <h2 className={`text-xl font-semibold ${userBackground === 'dark' ? 'text-white' : 'text-gray-900'}`}> Current Main Tank Levels</h2>
              <span className={`text-sm ${userBackground === 'dark' ? 'text-gray-400' : 'text-gray-400'}`}>ðŸ”’ View Only - Managed via Imports</span>
            </div>
          </div>

          <div className="overflow-x-auto w-full">
            <table className="w-full min-w-[600px]">
              <thead className={userBackground === 'dark' ? 'bg-red-900' : 'bg-red-900'}>
                <tr>
                  <th className={`px-6 py-4 text-left text-sm font-medium uppercase tracking-wider ${userBackground === 'dark' ? 'text-gray-400' : 'text-gray-200'}`}>Fuel Type</th>
                  <th className={`px-6 py-4 text-left text-sm font-medium uppercase tracking-wider ${userBackground === 'dark' ? 'text-gray-400' : 'text-gray-200'}`}>Current Stock (L)</th>
                  <th className={`px-6 py-4 text-left text-sm font-medium uppercase tracking-wider ${userBackground === 'dark' ? 'text-gray-400' : 'text-gray-200'}`}>Capacity (L)</th>
                  <th className={`px-6 py-4 text-left text-sm font-medium uppercase tracking-wider ${userBackground === 'dark' ? 'text-gray-400' : 'text-gray-200'}`}>Status</th>
                  <th className={`px-6 py-4 text-left text-sm font-medium uppercase tracking-wider ${userBackground === 'dark' ? 'text-gray-400' : 'text-gray-200'}`}>Percentage</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${userBackground === 'dark' ? 'divide-gray-700' : 'divide-gray-200'}`}>
                {Object.keys(fuelStock).map((fuelType) => {
                  const status = getStatus(fuelType);
                  const percentage = calculatePercentage(fuelType);
                  const amount = (fuelStock as any)[fuelType] || 0;
                  const isFull = percentage >= 100;
                  
                  return (
                    <tr key={fuelType} className={userBackground === 'dark' ? 'hover:bg-gray-800/50' : 'hover:bg-gray-50'}>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex flex-wrap items-center space-x-2">
                          <span className={`font-semibold text-base ${userBackground === 'dark' ? 'text-white' : 'text-gray-900'}`}>{fuelType}</span>
                          <span className={`px-3 py-1 text-sm rounded-full ${status.bg} ${status.color}`}>
                            {status.label}
                          </span>
                          {isFull && (
                            <span className="px-3 py-1 text-sm rounded-full bg-red-100 text-red-600 font-bold animate-pulse">
                              ðŸš« FULL
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`text-base font-medium ${userBackground === 'dark' ? 'text-white' : 'text-gray-900'}`}>{amount.toFixed(1)}L</span>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`text-base ${userBackground === 'dark' ? 'text-gray-400' : 'text-gray-500'}`}>100,000L</span>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center space-x-2">
                          <div className={`w-24 rounded-full h-2.5 ${userBackground === 'dark' ? 'bg-gray-700' : 'bg-gray-200'}`}>
                            <div 
                              className={`h-2.5 rounded-full ${
                                isFull ? 'bg-red-500' :
                                percentage >= 80 ? 'bg-green-500' :
                                percentage >= 50 ? 'bg-yellow-500' :
                                percentage >= 20 ? 'bg-orange-500' :
                                'bg-red-500'
                              }`}
                              style={{ width: `${Math.min(percentage, 100)}%` }}
                            />
                          </div>
                          <span className={`text-sm ${userBackground === 'dark' ? 'text-gray-400' : 'text-gray-500'}`}>{percentage.toFixed(0)}%</span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`text-base font-medium ${userBackground === 'dark' ? 'text-white' : 'text-gray-900'}`}>
                          {percentage.toFixed(1)}%
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Info Section */}
        <div className={`p-4 rounded-lg border ${userBackground === 'dark' ? 'bg-cyan-500/30 border-cyan-700 text-cyan-200' : 'bg-cyan-700 border-cyan-200 text-cyan-700'} w-full`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center space-x-4">
              <span className={`text-base font-medium ${userBackground === 'dark' ? 'text-gray-100' : 'text-gray-200'}`}>â„¹ï¸ Information:</span>
              <span className={`text-base ${userBackground === 'dark' ? 'text-cyan-300' : 'text-cyan-300'}`}>Fuel levels are automatically managed through imports</span>
            </div>
            <div className={`text-base ${userBackground === 'dark' ? 'text-cyan-300' : 'text-cyan-300'}`}>
              ðŸ’¡ Fuel is added only via the Import Fuel page
            </div>
          </div>
        </div>

        {/* Legend */}
        <div className={`rounded-lg p-4 border ${userBackground === 'dark' ? 'border-gray-700 bg-gray-800/50' : 'border-gray-200 bg-gray-50'} w-full`}>
          <div className="flex flex-wrap items-center gap-4 text-base">
            <span className={`font-medium ${userBackground === 'dark' ? 'text-gray-300' : 'text-gray-700'}`}>Status Legend:</span>
            <span className="flex items-center space-x-1">
              <span className="w-3 h-3 bg-red-500 rounded-full"></span>
              <span className={userBackground === 'dark' ? 'text-gray-300' : 'text-gray-600'}>Full (100%)</span>
            </span>
            <span className="flex items-center space-x-1">
              <span className="w-3 h-3 bg-green-500 rounded-full"></span>
              <span className={userBackground === 'dark' ? 'text-gray-300' : 'text-gray-600'}>Full (80%+)</span>
            </span>
            <span className="flex items-center space-x-1">
              <span className="w-3 h-3 bg-yellow-500 rounded-full"></span>
              <span className={userBackground === 'dark' ? 'text-gray-300' : 'text-gray-600'}>Moderate (50-80%)</span>
            </span>
            <span className="flex items-center space-x-1">
              <span className="w-3 h-3 bg-orange-500 rounded-full"></span>
              <span className={userBackground === 'dark' ? 'text-gray-300' : 'text-gray-600'}>Low (20-50%)</span>
            </span>
            <span className="flex items-center space-x-1">
              <span className="w-3 h-3 bg-red-500 rounded-full"></span>
              <span className={userBackground === 'dark' ? 'text-gray-300' : 'text-gray-600'}>Critical (0-20%)</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}





