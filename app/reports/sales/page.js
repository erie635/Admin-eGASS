'use client';

import { useState, useEffect, useRef } from 'react';
import { db, auth } from '../../../lib/firebase';
import { collection, doc, getDoc, getDocs, orderBy, query } from 'firebase/firestore';
import toast from 'react-hot-toast';
import Link from 'next/link';


// ============================================================
// HELPER FUNCTIONS
// ============================================================

// Safely convert Firestore Timestamp / Date / string to Date
const toSafeDate = (value) => {
  if (!value) return null;

  try {
    // Firestore Timestamp
    if (typeof value?.toDate === 'function') {
      const date = value.toDate();

      return date instanceof Date && !isNaN(date.getTime())
        ? date
        : null;
    }

    // JavaScript Date
    if (value instanceof Date) {
      return !isNaN(value.getTime()) ? value : null;
    }

    // String / number
    const date = new Date(value);

    if (isNaN(date.getTime())) {
      return null;
    }

    return date;
  } catch (error) {
    console.error('Error converting date:', error);
    return null;
  }
};


// Safely convert numeric Firestore values
const toSafeNumber = (value) => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string') {
    const cleaned = value.replace(/,/g, '').trim();
    const parsed = Number(cleaned);

    return Number.isFinite(parsed) ? parsed : 0;
  }

  return 0;
};


export default function SalesReport() {
  const [salesData, setSalesData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [totalStats, setTotalStats] = useState({
    totalRevenue: 0,
    totalLitres: 0,
    totalOrders: 0
  });

  const [userBackground, setUserBackground] = useState('white');

  // Offline state
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [dataSource, setDataSource] = useState('cached');
  const [lastUpdated, setLastUpdated] = useState(null);

  // States for pagination and filtering
  const [showAllSales, setShowAllSales] = useState(false);
  const [filteredSales, setFilteredSales] = useState([]);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [isFiltering, setIsFiltering] = useState(false);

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
      toast.error('You are offline - showing cached sales data');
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

  const saveToLocalStorage = (key, data) => {
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch (e) {
      console.error('Error saving to localStorage:', e);
    }
  };

  const loadFromLocalStorage = (key) => {
    try {
      const data = localStorage.getItem(key);
      return data ? JSON.parse(data) : null;
    } catch (e) {
      console.error('Error loading from localStorage:', e);
      return null;
    }
  };

  // ============================================================
  // FETCH USER BACKGROUND
  // ============================================================

  useEffect(() => {
    const fetchUserBackground = async () => {
      const currentUser = auth.currentUser;

      if (!currentUser) return;

      try {
        const userDoc = await getDoc(
          doc(db, 'users', currentUser.uid)
        );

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
  // FETCH SALES DATA MANUALLY (NOT REAL-TIME)
  // ============================================================

  const fetchSalesData = async (showLoading = true) => {
    if (showLoading) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }

    try {
      // Load cached data immediately
      const cachedSales = loadFromLocalStorage('cachedSalesData');
      const cachedStats = loadFromLocalStorage('cachedSalesStats');
      const cachedTimestamp = loadFromLocalStorage('cachedSalesTimestamp');
      
      if (cachedSales && cachedStats) {
        setSalesData(cachedSales);
        setFilteredSales(cachedSales);
        setTotalStats(cachedStats);
        setDataSource('cached');
        
        if (cachedTimestamp) {
          setLastUpdated(new Date(cachedTimestamp).toLocaleString());
        }
        
        if (showLoading) {
          setLoading(false);
        } else {
          setRefreshing(false);
        }
      }

      // Try to fetch fresh data from Firestore
      if (isOnline) {
        const driversCollection = collection(db, 'drivers');
        const snapshot = await getDocs(driversCollection);
        
        const allSales = [];

        snapshot.docs.forEach((driverDoc) => {
          const data = driverDoc.data();

          if (
            Array.isArray(data.salesHistory) &&
            data.salesHistory.length > 0
          ) {
            data.salesHistory.forEach((sale) => {
              allSales.push({
                ...sale,
                driverId: driverDoc.id,
                driverName: data.name || sale.driverName || 'Unknown Driver'
              });
            });
          }
        });

        // Sort all sales by date - newest first
        const sortedSales = allSales.sort((a, b) => {
          const dateA = toSafeDate(a.date);
          const dateB = toSafeDate(b.date);

          const timeA = dateA ? dateA.getTime() : 0;
          const timeB = dateB ? dateB.getTime() : 0;

          return timeB - timeA;
        });

        // Calculate total revenue
        const totalRevenue = sortedSales.reduce(
          (sum, sale) => {
            return sum + toSafeNumber(sale.totalAmount);
          },
          0
        );

        // Calculate total litres
        const totalLitres = sortedSales.reduce(
          (sum, sale) => {
            return sum + toSafeNumber(sale.litresSold);
          },
          0
        );

        // Total orders
        const totalOrders = sortedSales.length;

        const stats = {
          totalRevenue,
          totalLitres,
          totalOrders
        };

        setTotalStats(stats);
        setSalesData(sortedSales);
        setFilteredSales(sortedSales);
        setDataSource('live');
        
        // Save to localStorage
        saveToLocalStorage('cachedSalesData', sortedSales);
        saveToLocalStorage('cachedSalesStats', stats);
        saveToLocalStorage('cachedSalesTimestamp', Date.now());
        setLastUpdated(new Date().toLocaleString());

        if (!showLoading) {
          toast.success(`✅ Data refreshed! ${sortedSales.length} sales transactions`);
        }
      } else {
        // Offline - use cached data only
        toast.error('You are offline - showing cached data');
      }

    } catch (error) {
      console.error('Error fetching sales data:', error);
      
      // Fallback to cached data
      const cachedSales = loadFromLocalStorage('cachedSalesData');
      const cachedStats = loadFromLocalStorage('cachedSalesStats');
      
      if (cachedSales && cachedStats) {
        setSalesData(cachedSales);
        setFilteredSales(cachedSales);
        setTotalStats(cachedStats);
        setDataSource('cached');
        toast.error('Showing cached sales data');
      } else {
        toast.error('Failed to load sales data');
      }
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
    fetchSalesData(true);
  }, []);


  // ============================================================
  // FILTER SALES BY DATE
  // ============================================================

  const filterSalesByDate = () => {
    setIsFiltering(true);

    try {
      let filtered = [...salesData];


      // --------------------------------------------------------
      // DATE FROM
      // --------------------------------------------------------

      if (dateFrom) {
        const fromDate = new Date(`${dateFrom}T00:00:00`);

        filtered = filtered.filter((entry) => {
          const entryDate = toSafeDate(entry.date);

          if (!entryDate) return false;

          return entryDate.getTime() >= fromDate.getTime();
        });
      }


      // --------------------------------------------------------
      // DATE TO
      // --------------------------------------------------------

      if (dateTo) {
        const toDate = new Date(`${dateTo}T23:59:59.999`);

        filtered = filtered.filter((entry) => {
          const entryDate = toSafeDate(entry.date);

          if (!entryDate) return false;

          return entryDate.getTime() <= toDate.getTime();
        });
      }


      // --------------------------------------------------------
      // SORT FILTERED RESULTS
      // --------------------------------------------------------

      filtered.sort((a, b) => {
        const dateA = toSafeDate(a.date);
        const dateB = toSafeDate(b.date);

        const timeA = dateA ? dateA.getTime() : 0;
        const timeB = dateB ? dateB.getTime() : 0;

        return timeB - timeA;
      });


      setFilteredSales(filtered);


      if (filtered.length === 0) {
        toast('No sales found for the selected date range');
      } else {
        toast.success(
          `Found ${filtered.length} sales transactions`
        );
      }

    } catch (error) {
      console.error('Error filtering sales:', error);

      toast.error('Failed to filter sales');

    } finally {
      setIsFiltering(false);
    }
  };


  // ============================================================
  // RESET DATE FILTER
  // ============================================================

  const resetDateFilter = () => {
    setDateFrom('');
    setDateTo('');

    setFilteredSales(salesData);

    toast('Date filter cleared');
  };


  // ============================================================
  // TOGGLE SHOW ALL SALES
  // ============================================================

  const toggleShowAllSales = () => {
    const newShowAllState = !showAllSales;

    setShowAllSales(newShowAllState);

    if (newShowAllState) {
      if (dateFrom || dateTo) {
        filterSalesByDate();
      } else {
        setFilteredSales(salesData);
      }
    }
  };


  // ============================================================
  // GET DISPLAY SALES
  // ============================================================

  const getDisplaySales = () => {
    const sales = showAllSales
      ? filteredSales
      : salesData;

    return showAllSales
      ? sales
      : sales.slice(0, 10);
  };


  const displaySales = getDisplaySales();

  const hasMoreSales = salesData.length > 10;


  // ============================================================
  // BACKGROUND CLASS
  // ============================================================

  const getBackgroundClass = () => {
    switch (userBackground) {
      case 'dark':
        return 'bg-gray-900 text-white';

      case 'skyblue':
        return 'bg-gradient-to-br from-blue-100 to-blue-300';

      case 'gray':
        return 'bg-gray-200';

      default:
        return 'bg-gray-100';
    }
  };


  // ============================================================
  // CARD CLASS
  // ============================================================

  const getCardClass = () => {
    switch (userBackground) {
      case 'dark':
        return 'bg-gray-800/95 border-gray-700';

      case 'skyblue':
        return 'bg-white/90 backdrop-blur-sm shadow-lg';

      case 'gray':
        return 'bg-white shadow-lg';

      default:
        return 'bg-white shadow-lg';
    }
  };


  // ============================================================
  // LOADING
  // ============================================================

  if (loading) {
    return (
      <div
        className={`min-h-screen flex items-center justify-center ${getBackgroundClass()}`}
      >
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-500"></div>
      </div>
    );
  }


  // ============================================================
  // UI
  // ============================================================

  return (
    <div
      className={`min-h-screen p-4 md:p-6 transition-colors duration-300 ${getBackgroundClass()}`}
    >
      <div className="w-full max-w-full mx-auto">

        <div className="space-y-6 w-full">

          {/* HEADER */}

          <div className="flex flex-wrap items-center justify-between gap-4">

            <div>
              <h1 className="text-3xl font-bold">
                Sales Report
              </h1>

              <p
                className={`text-base mt-1 flex items-center gap-3 ${
                  userBackground === 'dark'
                    ? 'text-gray-400'
                    : 'text-gray-500'
                }`}
              >
                View all sales transactions
                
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
              {lastUpdated && (
                <p className={`text-sm mt-1 ${userBackground === 'dark' ? 'text-gray-400' : 'text-gray-500'}`}>
                  Last updated: {lastUpdated}
                  {!isOnline && <span className="ml-2 text-yellow-500">⚠️ Offline mode</span>}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Refresh Button */}
              <button
                onClick={() => fetchSalesData(false)}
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
                    <span className="animate-spin">⟳</span> Updating...
                  </>
                ) : (
                  <>
                    ⟳ {isOnline ? 'Refresh' : 'Reload Cache'}
                  </>
                )}
              </button>

              <Link
                href="/reports"
                className={`text-base ${
                  userBackground === 'dark'
                    ? 'text-gray-400 hover:text-gray-200'
                    : 'text-gray-500 hover:text-gray-700'
                } flex items-center space-x-1`}
              >
                <span>←</span>
                <span>Back to Reports</span>
              </Link>
            </div>

          </div>


          {/* SUMMARY CARDS */}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full">

            {/* TOTAL REVENUE */}

            <div
              className={`rounded-xl shadow-lg p-6 border ${
                userBackground === 'dark'
                  ? 'border-emerald-800'
                  : 'border-emerald-200'
              } ${getCardClass()} bg-emerald-500 dark:bg-emerald-900 hover:bg-emerald-600 dark:hover:bg-emerald-800 transition-all duration-300`}
            >
              <p className="text-base font-semibold uppercase tracking-wider text-emerald-100 dark:text-emerald-300">
                Total Revenue
              </p>

              <p className="text-4xl font-bold text-white dark:text-emerald-100 mt-1">
                KES {totalStats.totalRevenue.toLocaleString()}
              </p>
            </div>


            {/* TOTAL LITRES */}

            <div
              className={`rounded-xl shadow-lg p-6 border ${
                userBackground === 'dark'
                  ? 'border-sky-800'
                  : 'border-sky-200'
              } ${getCardClass()} bg-sky-500 dark:bg-sky-900 hover:bg-sky-600 dark:hover:bg-sky-800 transition-all duration-300`}
            >
              <p className="text-base font-semibold uppercase tracking-wider text-sky-100 dark:text-sky-300">
                Total Litres Sold
              </p>

              <p className="text-4xl font-bold text-white dark:text-sky-100 mt-1">
                {totalStats.totalLitres.toLocaleString()}L
              </p>
            </div>


            {/* TOTAL ORDERS */}

            <div
              className={`rounded-xl shadow-lg p-6 border ${
                userBackground === 'dark'
                  ? 'border-violet-800'
                  : 'border-violet-200'
              } ${getCardClass()} bg-violet-500 dark:bg-violet-900 hover:bg-violet-600 dark:hover:bg-violet-800 transition-all duration-300`}
            >
              <p className="text-base font-semibold uppercase tracking-wider text-violet-100 dark:text-violet-300">
                Total Orders
              </p>

              <p className="text-4xl font-bold text-white dark:text-violet-100 mt-1">
                {totalStats.totalOrders}
              </p>
            </div>

          </div>


          {/* SALES HISTORY */}

          <div
            className={`rounded-xl shadow-sm border ${
              userBackground === 'dark'
                ? 'border-gray-700'
                : 'border-gray-200'
            } ${getCardClass()} w-full`}
          >

            {/* SALES HEADER */}

            <div
              className={`p-6 border-b ${
                userBackground === 'dark'
                  ? 'border-gray-700'
                  : 'border-gray-200'
              }`}
            >

              <div className="flex flex-wrap items-center justify-between gap-4">

                <h2
                  className={`text-xl font-semibold ${
                    userBackground === 'dark'
                      ? 'text-white'
                      : 'text-gray-900'
                  }`}
                >
                  Sales History

                  <span
                    className={`text-base font-normal ml-2 ${
                      userBackground === 'dark'
                        ? 'text-gray-400'
                        : 'text-gray-500'
                    }`}
                  >
                    (
                    {showAllSales
                      ? filteredSales.length
                      : Math.min(10, salesData.length)}
                    {' '}of{' '}
                    {salesData.length}
                    {' '}transactions)
                  </span>

                  {/* Data source indicator on mobile */}
                  <span className="ml-2 text-xs font-normal">
                    {!isOnline && (
                      <span className="text-red-500">⚠️ Offline</span>
                    )}
                    {isOnline && dataSource === 'cached' && (
                      <span className="text-yellow-500">📦 Cached</span>
                    )}
                    {isOnline && dataSource === 'live' && (
                      <span className="text-green-500">🟢 Live</span>
                    )}
                  </span>

                </h2>


                {hasMoreSales && (
                  <button
                    onClick={toggleShowAllSales}
                    className="text-base text-blue-600 hover:text-blue-800 font-medium transition"
                  >
                    {showAllSales
                      ? 'Show Less'
                      : 'See All Transactions'}
                  </button>
                )}

              </div>

            </div>


            {/* DATE FILTER */}

            {showAllSales && (
              <div
                className={`p-4 border-b ${
                  userBackground === 'dark'
                    ? 'border-gray-700 bg-gray-800/50'
                    : 'border-gray-200 bg-gray-50'
                }`}
              >

                <div className="flex flex-wrap items-end gap-3">

                  {/* DATE FROM */}

                  <div>

                    <label
                      className={`block text-sm font-medium ${
                        userBackground === 'dark'
                          ? 'text-gray-400'
                          : 'text-gray-700'
                      } mb-1`}
                    >
                      Date From
                    </label>

                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) =>
                        setDateFrom(e.target.value)
                      }
                      className={`px-3 py-1.5 border rounded-lg text-base focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                        userBackground === 'dark'
                          ? 'bg-gray-700 text-white border-gray-600'
                          : 'bg-white border-gray-300'
                      }`}
                    />

                  </div>


                  {/* DATE TO */}

                  <div>

                    <label
                      className={`block text-sm font-medium ${
                        userBackground === 'dark'
                          ? 'text-gray-400'
                          : 'text-gray-700'
                      } mb-1`}
                    >
                      Date To
                    </label>

                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) =>
                        setDateTo(e.target.value)
                      }
                      className={`px-3 py-1.5 border rounded-lg text-base focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                        userBackground === 'dark'
                          ? 'bg-gray-700 text-white border-gray-600'
                          : 'bg-white border-gray-300'
                      }`}
                    />

                  </div>


                  {/* FILTER */}

                  <button
                    onClick={filterSalesByDate}
                    disabled={
                      isFiltering ||
                      (!dateFrom && !dateTo)
                    }
                    className={`px-4 py-1.5 text-base font-medium text-white rounded-lg transition ${
                      isFiltering ||
                      (!dateFrom && !dateTo)
                        ? 'bg-gray-400 cursor-not-allowed'
                        : 'bg-blue-500 hover:bg-blue-600'
                    }`}
                  >
                    {isFiltering
                      ? 'Filtering...'
                      : 'Filter'}
                  </button>


                  {/* CLEAR */}

                  {(dateFrom || dateTo) && (
                    <button
                      onClick={resetDateFilter}
                      className={`px-4 py-1.5 text-base font-medium rounded-lg transition ${
                        userBackground === 'dark'
                          ? 'text-gray-300 bg-gray-700 hover:bg-gray-600'
                          : 'text-gray-700 bg-gray-200 hover:bg-gray-300'
                      }`}
                    >
                      Clear
                    </button>
                  )}

                </div>

              </div>
            )}


            {/* TABLE */}

            <div className="overflow-x-auto w-full">

              <table className="w-full min-w-[600px]">

                <thead
                  className={
                    userBackground === 'dark'
                      ? 'bg-red-900'
                      : 'bg-red-900'
                  }
                >

                  <tr>

                    <th
                      className={`px-6 py-4 text-left text-sm font-medium uppercase tracking-wider ${
                        userBackground === 'dark'
                          ? 'text-gray-400'
                          : 'text-gray-200'
                      }`}
                    >
                      Date
                    </th>

                    <th
                      className={`px-6 py-4 text-left text-sm font-medium uppercase tracking-wider ${
                        userBackground === 'dark'
                          ? 'text-gray-400'
                          : 'text-gray-200'
                      }`}
                    >
                      Driver
                    </th>

                    <th
                      className={`px-6 py-4 text-left text-sm font-medium uppercase tracking-wider ${
                        userBackground === 'dark'
                          ? 'text-gray-400'
                          : 'text-gray-200'
                      }`}
                    >
                      Fuel
                    </th>

                    <th
                      className={`px-6 py-4 text-left text-sm font-medium uppercase tracking-wider ${
                        userBackground === 'dark'
                          ? 'text-gray-400'
                          : 'text-gray-200'
                      }`}
                    >
                      Litres
                    </th>

                    <th
                      className={`px-6 py-4 text-left text-sm font-medium uppercase tracking-wider ${
                        userBackground === 'dark'
                          ? 'text-gray-400'
                          : 'text-gray-200'
                      }`}
                    >
                      Amount
                    </th>

                  </tr>

                </thead>


                <tbody
                  className={`divide-y ${
                    userBackground === 'dark'
                      ? 'divide-gray-700'
                      : 'divide-gray-200'
                  }`}
                >

                  {displaySales.length === 0 ? (

                    <tr>

                      <td
                        colSpan={5}
                        className={`px-6 py-8 text-center text-base ${
                          userBackground === 'dark'
                            ? 'text-gray-400'
                            : 'text-gray-500'
                        }`}
                      >
                        {showAllSales &&
                        (dateFrom || dateTo)
                          ? 'No sales found for the selected date range'
                          : 'No sales data found'}
                      </td>

                    </tr>

                  ) : (

                    displaySales.map((sale, index) => {

                      const saleDate =
                        toSafeDate(sale.date);

                      const litres =
                        toSafeNumber(sale.litresSold);

                      const amount =
                        toSafeNumber(sale.totalAmount);


                      return (
                        <tr
                          key={`${sale.driverId || 'driver'}-${sale.date || index}-${index}`}
                          className={
                            userBackground === 'dark'
                              ? 'hover:bg-gray-800/50'
                              : 'hover:bg-gray-50'
                          }
                        >

                          {/* DATE */}

                          <td
                            className={`px-6 py-4 whitespace-nowrap text-base ${
                              userBackground === 'dark'
                                ? 'text-gray-400'
                                : 'text-gray-500'
                            }`}
                          >
                            {saleDate
                              ? saleDate.toLocaleDateString()
                              : 'N/A'}
                          </td>


                          {/* DRIVER */}

                          <td
                            className={`px-6 py-4 whitespace-nowrap text-base ${
                              userBackground === 'dark'
                                ? 'text-white'
                                : 'text-gray-900'
                            }`}
                          >
                            {sale.driverName || 'N/A'}
                          </td>


                          {/* FUEL */}

                          <td
                            className={`px-6 py-4 whitespace-nowrap text-base ${
                              userBackground === 'dark'
                                ? 'text-white'
                                : 'text-gray-900'
                            }`}
                          >
                            {sale.fuelType || 'N/A'}
                          </td>


                          {/* LITRES */}

                          <td
                            className={`px-6 py-4 whitespace-nowrap text-base ${
                              userBackground === 'dark'
                                ? 'text-white'
                                : 'text-gray-900'
                            }`}
                          >
                            {litres.toLocaleString()}L
                          </td>


                          {/* AMOUNT */}

                          <td
                            className={`px-6 py-4 whitespace-nowrap text-base font-medium ${
                              userBackground === 'dark'
                                ? 'text-white'
                                : 'text-gray-900'
                            }`}
                          >
                            KES {amount.toLocaleString()}
                          </td>

                        </tr>
                      );

                    })

                  )}

                </tbody>

              </table>

            </div>

          </div>

        </div>

      </div>

    </div>
  );
}